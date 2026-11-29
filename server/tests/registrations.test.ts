import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { app } from '../src/app.js';
import { prisma } from '../src/db.js';
import { EventCategory, EventStatus, RegistrationStatus, Role } from '@prisma/client';

describe('F-03: Participant Registration, Capacity Enforcement, and Concurrency Protection', () => {
  let organizerId: string;
  let organizerSid: string;
  let participantASid: string;
  let participantBSid: string;
  let participantAId: string;
  let participantBId: string;
  let publishedEventId: string;

  beforeEach(async () => {
    await prisma.session.deleteMany();
    await prisma.registration.deleteMany();
    await prisma.event.deleteMany();
    await prisma.user.deleteMany();

    const passwordHash = await bcrypt.hash('Password123!', 10);

    const org = await prisma.user.create({
      data: { email: 'organizer@kmutt.ac.th', name: 'Org User', passwordHash, role: Role.ORGANIZER },
    });
    organizerId = org.id;

    const pA = await prisma.user.create({
      data: { email: 'studentA@kmutt.ac.th', name: 'Student A', passwordHash, role: Role.PARTICIPANT },
    });
    participantAId = pA.id;

    const pB = await prisma.user.create({
      data: { email: 'studentB@kmutt.ac.th', name: 'Student B', passwordHash, role: Role.PARTICIPANT },
    });
    participantBId = pB.id;

    organizerSid = crypto.randomBytes(32).toString('hex');
    await prisma.session.create({
      data: { id: organizerSid, userId: organizerId, expiresAt: new Date(Date.now() + 8 * 3600 * 1000) },
    });

    participantASid = crypto.randomBytes(32).toString('hex');
    await prisma.session.create({
      data: { id: participantASid, userId: participantAId, expiresAt: new Date(Date.now() + 8 * 3600 * 1000) },
    });

    participantBSid = crypto.randomBytes(32).toString('hex');
    await prisma.session.create({
      data: { id: participantBSid, userId: participantBId, expiresAt: new Date(Date.now() + 8 * 3600 * 1000) },
    });

    const event = await prisma.event.create({
      data: {
        title: 'Microservices Design Workshop',
        description: 'Hands on',
        category: EventCategory.WORKSHOP,
        location: 'Lab 3',
        startAt: new Date(Date.now() + 7 * 24 * 3600 * 1000),
        endAt: new Date(Date.now() + 7 * 24 * 3600 * 1000 + 3 * 3600 * 1000),
        capacity: 10,
        status: EventStatus.PUBLISHED,
        organizerId,
      },
    });
    publishedEventId = event.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  // TEST-F03-01: Happy path registration and own registrations retrieval
  it('TEST-F03-01: registers successfully, creates ACTIVE record, and retrieves via GET /api/registrations/me', async () => {
    const regRes = await request(app)
      .post(`/api/events/${publishedEventId}/registrations`)
      .set('Cookie', `sid=${participantASid}`);

    expect(regRes.status).toBe(201);
    expect(regRes.body.registration).toBeDefined();
    expect(regRes.body.registration.status).toBe(RegistrationStatus.ACTIVE);
    expect(regRes.body.registration.eventId).toBe(publishedEventId);
    expect(regRes.body.registration.userId).toBe(participantAId);

    // Retrieve via /api/registrations/me
    const meRes = await request(app)
      .get('/api/registrations/me')
      .set('Cookie', `sid=${participantASid}`);

    expect(meRes.status).toBe(200);
    expect(meRes.body.registrations.length).toBe(1);
    expect(meRes.body.registrations[0].event.id).toBe(publishedEventId);
  });

  // TEST-F03-02: Duplicate registration returns 409 Conflict
  it('TEST-F03-02: rejects duplicate registration attempt for the same event with 409 Conflict', async () => {
    // First registration
    const firstRes = await request(app)
      .post(`/api/events/${publishedEventId}/registrations`)
      .set('Cookie', `sid=${participantASid}`);
    expect(firstRes.status).toBe(201);

    // Second registration from same user
    const secondRes = await request(app)
      .post(`/api/events/${publishedEventId}/registrations`)
      .set('Cookie', `sid=${participantASid}`);
    expect(secondRes.status).toBe(409);
    expect(secondRes.body.error).toContain('Already registered');

    // Confirm only 1 row exists
    const count = await prisma.registration.count({
      where: { eventId: publishedEventId, userId: participantAId },
    });
    expect(count).toBe(1);
  });

  // TEST-F03-03: Full capacity rejection
  it('TEST-F03-03: rejects registration when event capacity is reached with 409 Conflict', async () => {
    // Create an event with capacity = 1
    const oneSeatEvent = await prisma.event.create({
      data: {
        title: 'Single Seat Seminar',
        description: 'Exclusive',
        category: EventCategory.SEMINAR,
        location: 'Room 501',
        startAt: new Date(Date.now() + 24 * 3600 * 1000),
        endAt: new Date(Date.now() + 26 * 3600 * 1000),
        capacity: 1,
        status: EventStatus.PUBLISHED,
        organizerId,
      },
    });

    // Participant A takes the only seat
    const firstReg = await request(app)
      .post(`/api/events/${oneSeatEvent.id}/registrations`)
      .set('Cookie', `sid=${participantASid}`);
    expect(firstReg.status).toBe(201);

    // Participant B attempts to register
    const secondReg = await request(app)
      .post(`/api/events/${oneSeatEvent.id}/registrations`)
      .set('Cookie', `sid=${participantBSid}`);
    expect(secondReg.status).toBe(409);
    expect(secondReg.body.error).toContain('full capacity');
  });

  // TEST-F03-04: Concurrency & Atomic Seat Allocation (NFR-03)
  it('TEST-F03-04: serializes 5 concurrent requests on a 1-seat event (exactly 1 succeeds, 4 fail with 409)', async () => {
    // Create a 1-seat event
    const concurrencyEvent = await prisma.event.create({
      data: {
        title: 'Extreme Concurrency Test Workshop',
        description: 'Race condition simulation',
        category: EventCategory.WORKSHOP,
        location: 'Room 101',
        startAt: new Date(Date.now() + 48 * 3600 * 1000),
        endAt: new Date(Date.now() + 50 * 3600 * 1000),
        capacity: 1,
        status: EventStatus.PUBLISHED,
        organizerId,
      },
    });

    // Create 5 distinct participant accounts and sessions
    const participantSids: string[] = [];
    for (let i = 1; i <= 5; i++) {
      const user = await prisma.user.create({
        data: {
          email: `race.student.${i}@kmutt.ac.th`,
          name: `Race Participant ${i}`,
          passwordHash: 'hash',
          role: Role.PARTICIPANT,
        },
      });
      const sid = crypto.randomBytes(32).toString('hex');
      await prisma.session.create({
        data: { id: sid, userId: user.id, expiresAt: new Date(Date.now() + 3600 * 1000) },
      });
      participantSids.push(sid);
    }

    // Fire 5 simultaneous requests via Promise.all
    const promises = participantSids.map((sid) =>
      request(app)
        .post(`/api/events/${concurrencyEvent.id}/registrations`)
        .set('Cookie', `sid=${sid}`)
    );

    const responses = await Promise.all(promises);
    const statuses = responses.map((r) => r.status);

    const successCount = statuses.filter((s) => s === 201).length;
    const conflictCount = statuses.filter((s) => s === 409).length;

    expect(successCount).toBe(1);
    expect(conflictCount).toBe(4);

    // Verify persisted rows in database is strictly 1
    const finalCount = await prisma.registration.count({
      where: { eventId: concurrencyEvent.id, status: RegistrationStatus.ACTIVE },
    });
    expect(finalCount).toBe(1);
  });

  // TEST-F03-05: Draft registration rejection
  it('TEST-F03-05: rejects registration on DRAFT events with 404 Not Found', async () => {
    const draftEvent = await prisma.event.create({
      data: {
        title: 'Draft Event',
        description: 'Desc',
        category: EventCategory.WORKSHOP,
        location: 'Lab',
        startAt: new Date(Date.now() + 24 * 3600 * 1000),
        endAt: new Date(Date.now() + 26 * 3600 * 1000),
        capacity: 10,
        status: EventStatus.DRAFT,
        organizerId,
      },
    });

    const res = await request(app)
      .post(`/api/events/${draftEvent.id}/registrations`)
      .set('Cookie', `sid=${participantASid}`);

    expect(res.status).toBe(404);
  });

  // TEST-F03-06: Privacy isolation for registrations
  it('TEST-F03-06: ensures Participant A never sees Participant B registrations, and blocks ORGANIZER role', async () => {
    // Participant B registers for event
    await request(app)
      .post(`/api/events/${publishedEventId}/registrations`)
      .set('Cookie', `sid=${participantBSid}`);

    // Participant A queries /api/registrations/me -> should be empty
    const resA = await request(app)
      .get('/api/registrations/me')
      .set('Cookie', `sid=${participantASid}`);

    expect(resA.status).toBe(200);
    expect(resA.body.registrations.length).toBe(0);

    // Organizer calls /api/registrations/me -> 403 Forbidden
    const resOrg = await request(app)
      .get('/api/registrations/me')
      .set('Cookie', `sid=${organizerSid}`);
    expect(resOrg.status).toBe(403);
  });

  // =========================================================================
  // BR-05 v2.0: Schedule-Overlap Prevention (Lab 7 Change Request)
  // =========================================================================

  // TEST-F03-08: Partial, contained, and identical overlap rejection + preserved duplicate/role checks
  it('TEST-F03-08: rejects partial, contained, and identical overlapping registrations with 409 SCHEDULE_CONFLICT while preserving duplicate and role checks', async () => {
    const baseDay = Date.now() + 10 * 24 * 3600 * 1000;
    const h = (hours: number) => new Date(baseDay + hours * 3600 * 1000);

    const baseEvent = await prisma.event.create({
      data: {
        title: 'Base Workshop 10-12',
        description: 'Base schedule',
        category: EventCategory.WORKSHOP,
        location: 'Room 101',
        startAt: h(10),
        endAt: h(12),
        capacity: 10,
        status: EventStatus.PUBLISHED,
        organizerId,
      },
    });

    const partialEvent = await prisma.event.create({
      data: {
        title: 'Partial Overlap 11-13',
        description: 'Overlaps tail',
        category: EventCategory.SEMINAR,
        location: 'Room 102',
        startAt: h(11),
        endAt: h(13),
        capacity: 10,
        status: EventStatus.PUBLISHED,
        organizerId,
      },
    });

    const containedEvent = await prisma.event.create({
      data: {
        title: 'Contained Overlap 10:30-11:30',
        description: 'Inside base',
        category: EventCategory.WORKSHOP,
        location: 'Room 103',
        startAt: h(10.5),
        endAt: h(11.5),
        capacity: 10,
        status: EventStatus.PUBLISHED,
        organizerId,
      },
    });

    const identicalEvent = await prisma.event.create({
      data: {
        title: 'Identical Overlap 10-12',
        description: 'Same window',
        category: EventCategory.SEMINAR,
        location: 'Room 104',
        startAt: h(10),
        endAt: h(12),
        capacity: 10,
        status: EventStatus.PUBLISHED,
        organizerId,
      },
    });

    // Register for base event
    const baseRes = await request(app)
      .post(`/api/events/${baseEvent.id}/registrations`)
      .set('Cookie', `sid=${participantASid}`);
    expect(baseRes.status).toBe(201);

    // Partial, contained, and identical overlaps must return 409 SCHEDULE_CONFLICT
    for (const conflictTarget of [partialEvent, containedEvent, identicalEvent]) {
      const res = await request(app)
        .post(`/api/events/${conflictTarget.id}/registrations`)
        .set('Cookie', `sid=${participantASid}`);

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('SCHEDULE_CONFLICT');
      expect(res.body.conflictingEvent).toEqual({
        id: baseEvent.id,
        title: baseEvent.title,
        startAt: baseEvent.startAt.toISOString(),
        endAt: baseEvent.endAt.toISOString(),
      });
    }

    // Preserved BR-05 v1.0: duplicate registration on baseEvent still returns 409 'Already registered' (not SCHEDULE_CONFLICT)
    const dupRes = await request(app)
      .post(`/api/events/${baseEvent.id}/registrations`)
      .set('Cookie', `sid=${participantASid}`);
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error).toContain('Already registered');
    expect(dupRes.body.code).not.toBe('SCHEDULE_CONFLICT');

    // Preserved BR-06: ORGANIZER still blocked with 403 Forbidden
    const orgRes = await request(app)
      .post(`/api/events/${partialEvent.id}/registrations`)
      .set('Cookie', `sid=${organizerSid}`);
    expect(orgRes.status).toBe(403);

    // Confirm Participant A has strictly 1 registration in DB
    const count = await prisma.registration.count({
      where: { userId: participantAId, status: RegistrationStatus.ACTIVE },
    });
    expect(count).toBe(1);
  });

  // TEST-F03-09: Touching back-to-back boundary is allowed ([startAt, endAt) half-open interval)
  it('TEST-F03-09: allows touching back-to-back events where endAt === startAt', async () => {
    const baseDay = Date.now() + 12 * 24 * 3600 * 1000;
    const h = (hours: number) => new Date(baseDay + hours * 3600 * 1000);

    const baseEvent = await prisma.event.create({
      data: {
        title: 'Midday Workshop 10-12',
        description: 'Base',
        category: EventCategory.WORKSHOP,
        location: 'Room 201',
        startAt: h(10),
        endAt: h(12),
        capacity: 10,
        status: EventStatus.PUBLISHED,
        organizerId,
      },
    });

    const afterEvent = await prisma.event.create({
      data: {
        title: 'Afternoon Workshop 12-14',
        description: 'Starts exactly when base ends',
        category: EventCategory.WORKSHOP,
        location: 'Room 202',
        startAt: h(12),
        endAt: h(14),
        capacity: 10,
        status: EventStatus.PUBLISHED,
        organizerId,
      },
    });

    const beforeEvent = await prisma.event.create({
      data: {
        title: 'Morning Seminar 08-10',
        description: 'Ends exactly when base starts',
        category: EventCategory.SEMINAR,
        location: 'Room 203',
        startAt: h(8),
        endAt: h(10),
        capacity: 10,
        status: EventStatus.PUBLISHED,
        organizerId,
      },
    });

    const res1 = await request(app)
      .post(`/api/events/${baseEvent.id}/registrations`)
      .set('Cookie', `sid=${participantASid}`);
    expect(res1.status).toBe(201);

    const res2 = await request(app)
      .post(`/api/events/${afterEvent.id}/registrations`)
      .set('Cookie', `sid=${participantASid}`);
    expect(res2.status).toBe(201);

    const res3 = await request(app)
      .post(`/api/events/${beforeEvent.id}/registrations`)
      .set('Cookie', `sid=${participantASid}`);
    expect(res3.status).toBe(201);

    const count = await prisma.registration.count({
      where: { userId: participantAId, status: RegistrationStatus.ACTIVE },
    });
    expect(count).toBe(3);
  });

  // TEST-F03-10: Same-user concurrent overlap race (NFR-03 + BR-05 v2.0)
  it('TEST-F03-10: serializes concurrent registrations by the same user to two overlapping events (1x 201, 1x 409 SCHEDULE_CONFLICT)', async () => {
    const baseDay = Date.now() + 14 * 24 * 3600 * 1000;
    const h = (hours: number) => new Date(baseDay + hours * 3600 * 1000);

    const raceEvent1 = await prisma.event.create({
      data: {
        title: 'Concurrent Overlap Race 1 (14-16)',
        description: 'Race 1',
        category: EventCategory.WORKSHOP,
        location: 'Lab A',
        startAt: h(14),
        endAt: h(16),
        capacity: 10,
        status: EventStatus.PUBLISHED,
        organizerId,
      },
    });

    const raceEvent2 = await prisma.event.create({
      data: {
        title: 'Concurrent Overlap Race 2 (15-17)',
        description: 'Race 2',
        category: EventCategory.SEMINAR,
        location: 'Lab B',
        startAt: h(15),
        endAt: h(17),
        capacity: 10,
        status: EventStatus.PUBLISHED,
        organizerId,
      },
    });

    const [r1, r2] = await Promise.all([
      request(app)
        .post(`/api/events/${raceEvent1.id}/registrations`)
        .set('Cookie', `sid=${participantASid}`),
      request(app)
        .post(`/api/events/${raceEvent2.id}/registrations`)
        .set('Cookie', `sid=${participantASid}`),
    ]);

    const responses = [r1, r2];
    const created = responses.filter((r) => r.status === 201);
    const conflicted = responses.filter((r) => r.status === 409);

    expect(created.length).toBe(1);
    expect(conflicted.length).toBe(1);
    expect(conflicted[0].body.code).toBe('SCHEDULE_CONFLICT');
    expect(conflicted[0].body.conflictingEvent).toBeDefined();

    const count = await prisma.registration.count({
      where: {
        userId: participantAId,
        eventId: { in: [raceEvent1.id, raceEvent2.id] },
        status: RegistrationStatus.ACTIVE,
      },
    });
    expect(count).toBe(1);
  });

  // TEST-F03-11: GET /api/events scheduleConflict indicator (FR-03 + BR-05 v2.0)
  it('TEST-F03-11: returns scheduleConflict on GET /api/events for conflicting events for PARTICIPANT and null for ORGANIZER', async () => {
    const baseDay = Date.now() + 16 * 24 * 3600 * 1000;
    const h = (hours: number) => new Date(baseDay + hours * 3600 * 1000);

    const baseEvent = await prisma.event.create({
      data: {
        title: 'Catalog Base Event 10-12',
        description: 'Registered',
        category: EventCategory.WORKSHOP,
        location: 'Room 301',
        startAt: h(10),
        endAt: h(12),
        capacity: 10,
        status: EventStatus.PUBLISHED,
        organizerId,
      },
    });

    const overlapEvent = await prisma.event.create({
      data: {
        title: 'Catalog Overlap Event 11-13',
        description: 'Conflicting',
        category: EventCategory.SEMINAR,
        location: 'Room 302',
        startAt: h(11),
        endAt: h(13),
        capacity: 10,
        status: EventStatus.PUBLISHED,
        organizerId,
      },
    });

    const touchingEvent = await prisma.event.create({
      data: {
        title: 'Catalog Touching Event 12-14',
        description: 'Back-to-back',
        category: EventCategory.WORKSHOP,
        location: 'Room 303',
        startAt: h(12),
        endAt: h(14),
        capacity: 10,
        status: EventStatus.PUBLISHED,
        organizerId,
      },
    });

    const regRes = await request(app)
      .post(`/api/events/${baseEvent.id}/registrations`)
      .set('Cookie', `sid=${participantASid}`);
    expect(regRes.status).toBe(201);

    // Participant view: overlapEvent has scheduleConflict; baseEvent & touchingEvent are null
    const partListRes = await request(app)
      .get('/api/events')
      .set('Cookie', `sid=${participantASid}`);
    expect(partListRes.status).toBe(200);

    const byId = new Map<string, any>(partListRes.body.events.map((e: any) => [e.id, e]));
    expect(byId.get(overlapEvent.id).scheduleConflict).toEqual({
      eventId: baseEvent.id,
      title: baseEvent.title,
      startAt: baseEvent.startAt.toISOString(),
      endAt: baseEvent.endAt.toISOString(),
    });
    expect(byId.get(baseEvent.id).scheduleConflict).toBeNull();
    expect(byId.get(touchingEvent.id).scheduleConflict).toBeNull();

    // Organizer view: all events have scheduleConflict: null
    const orgListRes = await request(app)
      .get('/api/events')
      .set('Cookie', `sid=${organizerSid}`);
    expect(orgListRes.status).toBe(200);
    for (const ev of orgListRes.body.events) {
      expect(ev.scheduleConflict).toBeNull();
    }
  });
});
