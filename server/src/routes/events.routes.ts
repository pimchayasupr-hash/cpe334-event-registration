import { Router, Response } from 'express';
import { AttendanceStatus, EventCategory, EventStatus, RegistrationStatus, Role } from '@prisma/client';
import { prisma } from '../db.js';
import { AuthenticatedRequest } from '../types/index.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { requireRole } from '../middleware/role.middleware.js';

export const eventsRouter = Router();

function parseValidCapacity(raw: unknown): number | null {
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 500) {
    return null;
  }
  return parsed;
}

// GET /api/events - List PUBLISHED (and CLOSED) events with optional search/filter (F-07)
eventsRouter.get('/', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const { category, q, availableOnly } = req.query;

  if (category !== undefined && category !== '') {
    if (category !== EventCategory.WORKSHOP && category !== EventCategory.SEMINAR) {
      return res.status(400).json({ error: 'Invalid category filter: must be WORKSHOP or SEMINAR' });
    }
  }

  const keyword = typeof q === 'string' ? q.trim() : '';

  const where: any = {
    status: { in: [EventStatus.PUBLISHED, EventStatus.CLOSED] },
  };
  if (category === EventCategory.WORKSHOP || category === EventCategory.SEMINAR) {
    where.category = category;
  }
  if (keyword) {
    where.OR = [
      { title: { contains: keyword, mode: 'insensitive' } },
      { description: { contains: keyword, mode: 'insensitive' } },
      { location: { contains: keyword, mode: 'insensitive' } },
    ];
  }

  const events = await prisma.event.findMany({
    where,
    orderBy: { startAt: 'asc' },
    include: {
      _count: {
        select: {
          registrations: { where: { status: RegistrationStatus.ACTIVE } },
        },
      },
    },
  });

  const activeRegistrations =
    req.user!.role === Role.PARTICIPANT
      ? await prisma.registration.findMany({
          where: {
            userId: req.user!.id,
            status: RegistrationStatus.ACTIVE,
          },
          include: {
            event: {
              select: { id: true, title: true, startAt: true, endAt: true },
            },
          },
          orderBy: { event: { startAt: 'asc' } },
        })
      : [];

  const now = Date.now();
  let formattedEvents = events.map((e) => {
    const activeCount = e._count.registrations;
    let scheduleConflict: {
      eventId: string;
      title: string;
      startAt: string;
      endAt: string;
    } | null = null;

    if (req.user!.role === Role.PARTICIPANT) {
      const conflict = activeRegistrations.find(
        (r) =>
          r.eventId !== e.id &&
          r.event.startAt.getTime() < e.endAt.getTime() &&
          r.event.endAt.getTime() > e.startAt.getTime()
      );
      if (conflict) {
        scheduleConflict = {
          eventId: conflict.event.id,
          title: conflict.event.title,
          startAt: conflict.event.startAt.toISOString(),
          endAt: conflict.event.endAt.toISOString(),
        };
      }
    }

    return {
      id: e.id,
      title: e.title,
      description: e.description,
      category: e.category,
      location: e.location,
      startAt: e.startAt.toISOString(),
      endAt: e.endAt.toISOString(),
      registrationDeadline: e.registrationDeadline ? e.registrationDeadline.toISOString() : null,
      capacity: e.capacity,
      status: e.status,
      activeRegistrationsCount: activeCount,
      remainingSeats: Math.max(0, e.capacity - activeCount),
      scheduleConflict,
    };
  });

  if (availableOnly === 'true') {
    formattedEvents = formattedEvents.filter(
      (e) =>
        e.status === EventStatus.PUBLISHED &&
        e.remainingSeats > 0 &&
        (!e.registrationDeadline || now <= new Date(e.registrationDeadline).getTime())
    );
  }

  return res.status(200).json({ events: formattedEvents });
});

// GET /api/organizer/events - List events owned by current ORGANIZER
eventsRouter.get('/organizer/events', requireAuth, requireRole(Role.ORGANIZER), async (req: AuthenticatedRequest, res: Response) => {
  const events = await prisma.event.findMany({
    where: { organizerId: req.user!.id },
    orderBy: { createdAt: 'desc' },
    include: {
      _count: {
        select: {
          registrations: { where: { status: RegistrationStatus.ACTIVE } },
        },
      },
    },
  });

  const formattedEvents = events.map((e) => {
    const activeCount = e._count.registrations;
    return {
      id: e.id,
      title: e.title,
      description: e.description,
      category: e.category,
      location: e.location,
      startAt: e.startAt.toISOString(),
      endAt: e.endAt.toISOString(),
      registrationDeadline: e.registrationDeadline ? e.registrationDeadline.toISOString() : null,
      capacity: e.capacity,
      status: e.status,
      activeRegistrationsCount: activeCount,
      remainingSeats: Math.max(0, e.capacity - activeCount),
    };
  });

  return res.status(200).json({ events: formattedEvents });
});

// POST /api/events - Create new DRAFT event (ORGANIZER only)
eventsRouter.post('/', requireAuth, requireRole(Role.ORGANIZER), async (req: AuthenticatedRequest, res: Response) => {
  const { title, description, category, location, startAt, endAt, capacity, registrationDeadline } = req.body || {};

  if (!title || !description || !category || !location || !startAt || !endAt || capacity === undefined) {
    return res.status(400).json({ error: 'All fields are required' });
  }

  // Capacity validation: 1 <= capacity <= 500
  const parsedCapacity = Number(capacity);
  if (!Number.isInteger(parsedCapacity) || parsedCapacity < 1 || parsedCapacity > 500) {
    return res.status(400).json({ error: 'Capacity must be an integer between 1 and 500' });
  }

  // Category validation
  if (category !== EventCategory.WORKSHOP && category !== EventCategory.SEMINAR) {
    return res.status(400).json({ error: 'Invalid category: must be WORKSHOP or SEMINAR' });
  }

  // Schedule validation: endAt > startAt
  const parsedStart = new Date(startAt);
  const parsedEnd = new Date(endAt);
  if (isNaN(parsedStart.getTime()) || isNaN(parsedEnd.getTime()) || parsedEnd.getTime() <= parsedStart.getTime()) {
    return res.status(400).json({ error: 'Invalid dates: endAt must be later than startAt' });
  }

  // Optional registrationDeadline validation (F-06): must be valid and <= startAt
  let parsedDeadline: Date | null = null;
  if (registrationDeadline !== undefined && registrationDeadline !== null && registrationDeadline !== '') {
    parsedDeadline = new Date(registrationDeadline);
    if (isNaN(parsedDeadline.getTime())) {
      return res.status(400).json({ error: 'Invalid registrationDeadline date' });
    }
    if (parsedDeadline.getTime() > parsedStart.getTime()) {
      return res.status(400).json({ error: 'registrationDeadline must be on or before startAt' });
    }
  }

  const newEvent = await prisma.event.create({
    data: {
      title: title.trim(),
      description: description.trim(),
      category,
      location: location.trim(),
      startAt: parsedStart,
      endAt: parsedEnd,
      registrationDeadline: parsedDeadline,
      capacity: parsedCapacity,
      status: EventStatus.DRAFT,
      organizerId: req.user!.id,
    },
  });

  return res.status(201).json({
    event: {
      id: newEvent.id,
      title: newEvent.title,
      description: newEvent.description,
      category: newEvent.category,
      location: newEvent.location,
      startAt: newEvent.startAt.toISOString(),
      endAt: newEvent.endAt.toISOString(),
      registrationDeadline: newEvent.registrationDeadline ? newEvent.registrationDeadline.toISOString() : null,
      capacity: newEvent.capacity,
      status: newEvent.status,
      organizerId: newEvent.organizerId,
    },
  });
});

// GET /api/events/:id - Get event details
eventsRouter.get('/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;

  const event = await prisma.event.findUnique({
    where: { id },
    include: {
      _count: {
        select: {
          registrations: { where: { status: RegistrationStatus.ACTIVE } },
        },
      },
    },
  });

  if (!event) {
    return res.status(404).json({ error: 'Event not found' });
  }

  // DRAFT events can only be viewed by the owning ORGANIZER
  if (event.status === EventStatus.DRAFT) {
    if (req.user!.role !== Role.ORGANIZER || event.organizerId !== req.user!.id) {
      return res.status(404).json({ error: 'Event not found' });
    }
  }

  const activeCount = event._count.registrations;
  return res.status(200).json({
    event: {
      id: event.id,
      title: event.title,
      description: event.description,
      category: event.category,
      location: event.location,
      startAt: event.startAt.toISOString(),
      endAt: event.endAt.toISOString(),
      registrationDeadline: event.registrationDeadline ? event.registrationDeadline.toISOString() : null,
      capacity: event.capacity,
      status: event.status,
      activeRegistrationsCount: activeCount,
      remainingSeats: Math.max(0, event.capacity - activeCount),
    },
  });
});

// POST /api/events/:id/publish - Transition DRAFT to PUBLISHED
const publishHandler = async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;

  const event = await prisma.event.findUnique({ where: { id } });
  if (!event) {
    return res.status(404).json({ error: 'Event not found' });
  }

  if (event.organizerId !== req.user!.id) {
    return res.status(403).json({ error: 'Forbidden: you do not own this event' });
  }

  if (event.status !== EventStatus.DRAFT) {
    return res.status(400).json({ error: 'Only DRAFT events can be published' });
  }

  // startAt must be in the future relative to server clock
  if (event.startAt.getTime() <= Date.now()) {
    return res.status(400).json({ error: 'Cannot publish event: startAt must be in the future' });
  }

  // F-06: if registrationDeadline is set, it must also be in the future at publish time
  if (event.registrationDeadline && event.registrationDeadline.getTime() <= Date.now()) {
    return res.status(400).json({ error: 'Cannot publish event: registrationDeadline must be in the future' });
  }

  const updated = await prisma.event.update({
    where: { id },
    data: { status: EventStatus.PUBLISHED },
  });

  return res.status(200).json({
    event: {
      id: updated.id,
      status: updated.status,
      title: updated.title,
      registrationDeadline: updated.registrationDeadline ? updated.registrationDeadline.toISOString() : null,
    },
  });
};

eventsRouter.post('/:id/publish', requireAuth, requireRole(Role.ORGANIZER), publishHandler);
eventsRouter.patch('/:id/publish', requireAuth, requireRole(Role.ORGANIZER), publishHandler);

// PATCH /api/events/:id/capacity - Update capacity
eventsRouter.patch('/:id/capacity', requireAuth, requireRole(Role.ORGANIZER), async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { capacity } = req.body || {};

  const parsedCapacity = parseValidCapacity(capacity);
  if (parsedCapacity === null) {
    return res.status(400).json({ error: 'Capacity must be an integer between 1 and 500' });
  }

  const event = await prisma.event.findUnique({
    where: { id },
    include: {
      _count: {
        select: {
          registrations: { where: { status: RegistrationStatus.ACTIVE } },
        },
      },
    },
  });

  if (!event) {
    return res.status(404).json({ error: 'Event not found' });
  }

  if (event.organizerId !== req.user!.id) {
    return res.status(403).json({ error: 'Forbidden: you do not own this event' });
  }

  const activeCount = event._count.registrations;
  if (parsedCapacity < activeCount) {
    return res.status(409).json({
      error: `Capacity cannot be reduced below current active registrations (${activeCount})`,
    });
  }

  const updated = await prisma.event.update({
    where: { id },
    data: { capacity: parsedCapacity },
  });

  return res.status(200).json({
    event: {
      id: updated.id,
      capacity: updated.capacity,
      activeRegistrationsCount: activeCount,
      remainingSeats: Math.max(0, updated.capacity - activeCount),
    },
  });
});

// PATCH /api/events/:id - Edit DRAFT or PUBLISHED event details (F-07)
eventsRouter.patch('/:id', requireAuth, requireRole(Role.ORGANIZER), async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const body = req.body || {};
  const updatableKeys = ['title', 'description', 'category', 'location', 'startAt', 'endAt', 'capacity', 'registrationDeadline'];
  if (!updatableKeys.some((k) => body[k] !== undefined)) {
    return res.status(400).json({ error: 'At least one updatable field is required' });
  }

  const event = await prisma.event.findUnique({
    where: { id },
    include: {
      _count: {
        select: {
          registrations: { where: { status: RegistrationStatus.ACTIVE } },
        },
      },
    },
  });

  if (!event) {
    return res.status(404).json({ error: 'Event not found' });
  }

  if (event.organizerId !== req.user!.id) {
    return res.status(403).json({ error: 'Forbidden: you do not own this event' });
  }

  if (event.status === EventStatus.CLOSED) {
    return res.status(409).json({ error: 'Closed events cannot be edited' });
  }

  const nextTitle = body.title !== undefined ? String(body.title).trim() : event.title;
  const nextDescription = body.description !== undefined ? String(body.description).trim() : event.description;
  const nextLocation = body.location !== undefined ? String(body.location).trim() : event.location;
  if (!nextTitle || !nextDescription || !nextLocation) {
    return res.status(400).json({ error: 'Title, description, and location cannot be empty' });
  }

  const nextCategory = body.category !== undefined ? body.category : event.category;
  if (nextCategory !== EventCategory.WORKSHOP && nextCategory !== EventCategory.SEMINAR) {
    return res.status(400).json({ error: 'Invalid category: must be WORKSHOP or SEMINAR' });
  }

  const nextStart = body.startAt !== undefined ? new Date(body.startAt) : event.startAt;
  const nextEnd = body.endAt !== undefined ? new Date(body.endAt) : event.endAt;
  if (isNaN(nextStart.getTime()) || isNaN(nextEnd.getTime()) || nextEnd.getTime() <= nextStart.getTime()) {
    return res.status(400).json({ error: 'Invalid dates: endAt must be later than startAt' });
  }

  if (event.status === EventStatus.PUBLISHED && nextStart.getTime() <= Date.now()) {
    return res.status(400).json({ error: 'Published event startAt must remain in the future' });
  }

  let nextDeadline: Date | null = event.registrationDeadline;
  if (body.registrationDeadline !== undefined) {
    if (body.registrationDeadline === null || body.registrationDeadline === '') {
      nextDeadline = null;
    } else {
      nextDeadline = new Date(body.registrationDeadline);
      if (isNaN(nextDeadline.getTime())) {
        return res.status(400).json({ error: 'Invalid registrationDeadline date' });
      }
    }
  }
  if (nextDeadline && nextDeadline.getTime() > nextStart.getTime()) {
    return res.status(400).json({ error: 'registrationDeadline must be on or before startAt' });
  }

  const nextCapacity = body.capacity !== undefined ? parseValidCapacity(body.capacity) : event.capacity;
  if (nextCapacity === null) {
    return res.status(400).json({ error: 'Capacity must be an integer between 1 and 500' });
  }

  const activeCount = event._count.registrations;
  if (nextCapacity < activeCount) {
    return res.status(409).json({
      error: `Capacity cannot be reduced below current active registrations (${activeCount})`,
    });
  }

  const updated = await prisma.event.update({
    where: { id },
    data: {
      title: nextTitle,
      description: nextDescription,
      category: nextCategory,
      location: nextLocation,
      startAt: nextStart,
      endAt: nextEnd,
      registrationDeadline: nextDeadline,
      capacity: nextCapacity,
    },
  });

  return res.status(200).json({
    event: {
      id: updated.id,
      title: updated.title,
      description: updated.description,
      category: updated.category,
      location: updated.location,
      startAt: updated.startAt.toISOString(),
      endAt: updated.endAt.toISOString(),
      registrationDeadline: updated.registrationDeadline ? updated.registrationDeadline.toISOString() : null,
      capacity: updated.capacity,
      status: updated.status,
      activeRegistrationsCount: activeCount,
      remainingSeats: Math.max(0, updated.capacity - activeCount),
    },
  });
});

// POST /api/events/:id/close - Close PUBLISHED event registration (F-07)
eventsRouter.post('/:id/close', requireAuth, requireRole(Role.ORGANIZER), async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;

  const event = await prisma.event.findUnique({ where: { id } });
  if (!event) {
    return res.status(404).json({ error: 'Event not found' });
  }

  if (event.organizerId !== req.user!.id) {
    return res.status(403).json({ error: 'Forbidden: you do not own this event' });
  }

  if (event.status !== EventStatus.PUBLISHED) {
    return res.status(409).json({ error: 'Only PUBLISHED events can be closed' });
  }

  const updated = await prisma.event.update({
    where: { id },
    data: { status: EventStatus.CLOSED },
  });

  return res.status(200).json({
    event: {
      id: updated.id,
      title: updated.title,
      status: updated.status,
    },
  });
});

// GET /api/events/:id/registrations (and alias /:id/roster) - Organizer Registrant Roster
const rosterHandler = async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;

  const event = await prisma.event.findUnique({ where: { id } });
  if (!event) {
    return res.status(404).json({ error: 'Event not found' });
  }

  if (event.organizerId !== req.user!.id) {
    return res.status(403).json({ error: 'Forbidden: you do not own this event' });
  }

  const registrations = await prisma.registration.findMany({
    where: {
      eventId: id,
      status: RegistrationStatus.ACTIVE,
    },
    orderBy: { createdAt: 'asc' },
    include: {
      user: {
        select: { id: true, name: true, email: true },
      },
    },
  });

  return res.status(200).json({
    event: {
      id: event.id,
      title: event.title,
      capacity: event.capacity,
      status: event.status,
      activeRegistrationsCount: registrations.length,
    },
    registrations: registrations.map((r) => ({
      id: r.id,
      status: r.status,
      attendanceStatus: r.attendanceStatus,
      checkedInAt: r.checkedInAt ? r.checkedInAt.toISOString() : null,
      checkedInBy: r.checkedInBy ?? null,
      createdAt: r.createdAt.toISOString(),
      participant: r.user,
    })),
  });
};

eventsRouter.get('/:id/registrations', requireAuth, requireRole(Role.ORGANIZER), rosterHandler);
eventsRouter.get('/:id/roster', requireAuth, requireRole(Role.ORGANIZER), rosterHandler);

// PATCH /api/events/:id/registrations/:regId/attendance - Record or update attendance (F-08)
eventsRouter.patch(
  '/:id/registrations/:regId/attendance',
  requireAuth,
  requireRole(Role.ORGANIZER),
  async (req: AuthenticatedRequest, res: Response) => {
    const { id, regId } = req.params;
    const { attendanceStatus } = req.body || {};

    if (attendanceStatus !== AttendanceStatus.PRESENT && attendanceStatus !== AttendanceStatus.ABSENT) {
      return res.status(400).json({ error: 'attendanceStatus must be PRESENT or ABSENT' });
    }

    const event = await prisma.event.findUnique({ where: { id } });
    if (!event) {
      return res.status(404).json({ error: 'Event not found' });
    }

    if (event.organizerId !== req.user!.id) {
      return res.status(403).json({ error: 'Forbidden: you do not own this event' });
    }

    if (event.status === EventStatus.DRAFT) {
      return res.status(409).json({ error: 'Cannot record attendance for a DRAFT event' });
    }

    const registration = await prisma.registration.findFirst({
      where: { id: regId, eventId: id },
    });
    if (!registration) {
      return res.status(404).json({ error: 'Registration not found for this event' });
    }

    if (registration.status !== RegistrationStatus.ACTIVE) {
      return res.status(409).json({ error: 'Cannot record attendance for a cancelled registration' });
    }

    const updated = await prisma.registration.update({
      where: { id: regId },
      data: {
        attendanceStatus,
        checkedInAt: new Date(),
        checkedInBy: req.user!.id,
      },
    });

    return res.status(200).json({
      registration: {
        id: updated.id,
        eventId: updated.eventId,
        status: updated.status,
        attendanceStatus: updated.attendanceStatus,
        checkedInAt: updated.checkedInAt ? updated.checkedInAt.toISOString() : null,
        checkedInBy: updated.checkedInBy ?? null,
      },
    });
  }
);

// GET /api/events/:id/summary - Event attendance summary report (F-09)
eventsRouter.get('/:id/summary', requireAuth, requireRole(Role.ORGANIZER), async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;

  const event = await prisma.event.findUnique({ where: { id } });
  if (!event) {
    return res.status(404).json({ error: 'Event not found' });
  }

  if (event.organizerId !== req.user!.id) {
    return res.status(403).json({ error: 'Forbidden: you do not own this event' });
  }

  const registrations = await prisma.registration.findMany({
    where: { eventId: id },
    select: { status: true, attendanceStatus: true },
  });

  let activeRegistrationsCount = 0;
  let cancelledRegistrationsCount = 0;
  let presentCount = 0;
  let absentCount = 0;
  let unmarkedCount = 0;

  for (const r of registrations) {
    if (r.status === RegistrationStatus.CANCELLED) {
      cancelledRegistrationsCount++;
      continue;
    }
    if (r.status === RegistrationStatus.ACTIVE) {
      activeRegistrationsCount++;
      if (r.attendanceStatus === AttendanceStatus.PRESENT) {
        presentCount++;
      } else if (r.attendanceStatus === AttendanceStatus.ABSENT) {
        absentCount++;
      } else {
        unmarkedCount++;
      }
    }
  }

  const remainingSeats = Math.max(0, event.capacity - activeRegistrationsCount);
  const attendanceRate =
    activeRegistrationsCount === 0
      ? 0
      : Math.round((presentCount / activeRegistrationsCount) * 10000) / 100;

  return res.status(200).json({
    summary: {
      eventId: event.id,
      title: event.title,
      status: event.status,
      capacity: event.capacity,
      remainingSeats,
      activeRegistrationsCount,
      cancelledRegistrationsCount,
      presentCount,
      absentCount,
      unmarkedCount,
      attendanceRate,
    },
  });
});
