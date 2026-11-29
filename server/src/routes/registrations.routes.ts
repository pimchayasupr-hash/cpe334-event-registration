import { Router, Response } from 'express';
import { EventStatus, RegistrationStatus, Role } from '@prisma/client';
import { prisma } from '../db.js';
import { AuthenticatedRequest } from '../types/index.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { requireRole } from '../middleware/role.middleware.js';

export const registrationsRouter = Router();

class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConflictError';
  }
}

class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotFoundError';
  }
}

class ForbiddenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ForbiddenError';
  }
}

interface ConflictingEventPayload {
  id: string;
  title: string;
  startAt: string;
  endAt: string;
}

class ScheduleConflictError extends Error {
  public readonly conflictingEvent: ConflictingEventPayload;

  constructor(event: { id: string; title: string; startAt: Date; endAt: Date }) {
    super('Schedule conflict with an existing active registration');
    this.name = 'ScheduleConflictError';
    this.conflictingEvent = {
      id: event.id,
      title: event.title,
      startAt: event.startAt.toISOString(),
      endAt: event.endAt.toISOString(),
    };
  }
}

// POST /api/events/:id/registrations (and alias /events/:id/register) - Register for an event (PARTICIPANT only)
const registerHandler = async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const userId = req.user!.id;

  try {
    const registration = await prisma.$transaction(async (tx) => {
      // 1. Acquire exclusive row-level lock on the User row FIRST (User -> Event lock hierarchy)
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "User" WHERE id = ${userId}::uuid FOR UPDATE
      `;

      // 2. Acquire exclusive row-level lock on the target Event row SECOND
      const events = await tx.$queryRaw<
        Array<{
          id: string;
          status: string;
          capacity: number;
          startAt: Date;
          endAt: Date;
          registrationDeadline: Date | null;
        }>
      >`
        SELECT id, status, capacity, "startAt", "endAt", "registrationDeadline" FROM "Event" WHERE id = ${id}::uuid FOR UPDATE
      `;

      const event = events[0];
      if (!event) {
        throw new NotFoundError('Event not found');
      }

      // BR-03 & F-07: Reject DRAFT (404) and CLOSED (409)
      if (event.status === EventStatus.CLOSED) {
        throw new ConflictError('Event registration is closed');
      }
      if (event.status !== EventStatus.PUBLISHED) {
        throw new NotFoundError('Event not available for registration');
      }

      // F-06: Enforce registrationDeadline (if configured) and event startAt
      const now = Date.now();
      if (event.registrationDeadline && now > new Date(event.registrationDeadline).getTime()) {
        throw new ConflictError('Registration deadline has passed');
      }
      if (now >= new Date(event.startAt).getTime()) {
        throw new ConflictError('Event has already started');
      }

      // BR-05 / AD-05: Check for an existing ACTIVE registration (allows re-registration after CANCELLED)
      const existing = await tx.registration.findFirst({
        where: {
          eventId: id,
          userId,
          status: RegistrationStatus.ACTIVE,
        },
      });

      if (existing) {
        throw new ConflictError('Already registered for this event');
      }

      // BR-05 (v2.0): Check for half-open [startAt, endAt) schedule overlap with existing ACTIVE registrations
      const conflictingReg = await tx.registration.findFirst({
        where: {
          userId,
          status: RegistrationStatus.ACTIVE,
          eventId: { not: id },
          event: {
            startAt: { lt: event.endAt },
            endAt: { gt: event.startAt },
          },
        },
        include: {
          event: {
            select: { id: true, title: true, startAt: true, endAt: true },
          },
        },
        orderBy: { event: { startAt: 'asc' } },
      });

      if (conflictingReg) {
        throw new ScheduleConflictError(conflictingReg.event);
      }

      // BR-04: Count active registrations inside the lock boundary
      const activeCount = await tx.registration.count({
        where: { eventId: id, status: RegistrationStatus.ACTIVE },
      });

      // BR-04: Invariant check against room capacity
      if (activeCount >= event.capacity) {
        throw new ConflictError('Event is at full capacity');
      }

      // 7. Insert new ACTIVE registration
      return await tx.registration.create({
        data: {
          eventId: id,
          userId,
          status: RegistrationStatus.ACTIVE,
        },
      });
    });

    return res.status(201).json({
      registration: {
        id: registration.id,
        eventId: registration.eventId,
        userId: registration.userId,
        status: registration.status,
        createdAt: registration.createdAt.toISOString(),
      },
    });
  } catch (err: any) {
    if (err instanceof NotFoundError) {
      return res.status(404).json({ error: err.message });
    }
    if (err instanceof ScheduleConflictError) {
      return res.status(409).json({
        error: err.message,
        code: 'SCHEDULE_CONFLICT',
        conflictingEvent: err.conflictingEvent,
      });
    }
    if (err instanceof ConflictError) {
      return res.status(409).json({ error: err.message });
    }
    // PostgreSQL partial unique index violation fallback (P2002)
    if (err.code === 'P2002') {
      return res.status(409).json({ error: 'Already registered for this event' });
    }
    console.error('Registration transaction error:', err);
    return res.status(500).json({ error: 'Internal server error during registration' });
  }
};

registrationsRouter.post('/events/:id/registrations', requireAuth, requireRole(Role.PARTICIPANT), registerHandler);
registrationsRouter.post('/events/:id/register', requireAuth, requireRole(Role.PARTICIPANT), registerHandler);

// POST /api/registrations/:id/cancel - Cancel own ACTIVE registration (F-05, F-06)
const cancelRegistrationHandler = async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const userId = req.user!.id;

  try {
    const updated = await prisma.$transaction(async (tx) => {
      const registration = await tx.registration.findUnique({
        where: { id },
      });

      if (!registration) {
        throw new NotFoundError('Registration not found');
      }

      // BR-07: Strict ownership check
      if (registration.userId !== userId) {
        throw new ForbiddenError('Forbidden: you do not own this registration');
      }

      // Lock parent Event row to serialize with concurrent registrations/deadline checks
      const events = await tx.$queryRaw<
        Array<{ id: string; startAt: Date; registrationDeadline: Date | null }>
      >`
        SELECT id, "startAt", "registrationDeadline" FROM "Event" WHERE id = ${registration.eventId}::uuid FOR UPDATE
      `;
      const event = events[0];
      if (!event) {
        throw new NotFoundError('Event not found');
      }

      // Re-read inside lock to avoid double-cancel race
      const lockedReg = await tx.registration.findUnique({ where: { id } });
      if (!lockedReg || lockedReg.status !== RegistrationStatus.ACTIVE) {
        throw new ConflictError('Registration is already cancelled');
      }

      const now = Date.now();
      if (now >= new Date(event.startAt).getTime()) {
        throw new ConflictError('Cannot cancel registration after event has started');
      }
      if (event.registrationDeadline && now > new Date(event.registrationDeadline).getTime()) {
        throw new ConflictError('Cannot cancel registration after registration deadline');
      }

      return await tx.registration.update({
        where: { id },
        data: {
          status: RegistrationStatus.CANCELLED,
          cancelledAt: new Date(),
        },
      });
    });

    return res.status(200).json({
      registration: {
        id: updated.id,
        eventId: updated.eventId,
        userId: updated.userId,
        status: updated.status,
        createdAt: updated.createdAt.toISOString(),
        cancelledAt: updated.cancelledAt ? updated.cancelledAt.toISOString() : null,
      },
    });
  } catch (err: any) {
    if (err instanceof NotFoundError) {
      return res.status(404).json({ error: err.message });
    }
    if (err instanceof ForbiddenError) {
      return res.status(403).json({ error: err.message });
    }
    if (err instanceof ConflictError) {
      return res.status(409).json({ error: err.message });
    }
    console.error('Cancellation transaction error:', err);
    return res.status(500).json({ error: 'Internal server error during cancellation' });
  }
};

registrationsRouter.post('/registrations/:id/cancel', requireAuth, requireRole(Role.PARTICIPANT), cancelRegistrationHandler);

// GET /api/registrations/me (and alias /my-registrations) - List current participant's registrations
const myRegistrationsHandler = async (req: AuthenticatedRequest, res: Response) => {
  const registrations = await prisma.registration.findMany({
    where: {
      userId: req.user!.id,
    },
    orderBy: { createdAt: 'desc' },
    include: {
      event: {
        select: {
          id: true,
          title: true,
          category: true,
          location: true,
          startAt: true,
          endAt: true,
          registrationDeadline: true,
          capacity: true,
        },
      },
    },
  });

  return res.status(200).json({
    registrations: registrations.map((r) => ({
      id: r.id,
      eventId: r.eventId,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
      cancelledAt: r.cancelledAt ? r.cancelledAt.toISOString() : null,
      event: {
        id: r.event.id,
        title: r.event.title,
        category: r.event.category,
        location: r.event.location,
        startAt: r.event.startAt.toISOString(),
        endAt: r.event.endAt.toISOString(),
        registrationDeadline: r.event.registrationDeadline ? r.event.registrationDeadline.toISOString() : null,
        capacity: r.event.capacity,
      },
    })),
  });
};

registrationsRouter.get('/registrations/me', requireAuth, requireRole(Role.PARTICIPANT), myRegistrationsHandler);
registrationsRouter.get('/my-registrations', requireAuth, requireRole(Role.PARTICIPANT), myRegistrationsHandler);
