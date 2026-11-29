import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { app } from '../src/app.js';
import { prisma } from '../src/db.js';
import { EventCategory, EventStatus, Role } from '@prisma/client';

describe('F-07: Event Editing, Registration Closing, and Catalog Search/Filtering', () => {
  let organizerAId: string;
  let organizerASid: string;
  let organizerBSid: string;
  let participantSid: string;
  let participantId: string;

  beforeEach(async () => {
    await prisma.session.deleteMany();
    await prisma.registration.deleteMany();
    await prisma.event.deleteMany();
    await prisma.user.deleteMany();

    const passwordHash = await bcrypt.hash('Password123!', 10);

    const orgA = await prisma.user.create({
      data: { email: 'orgA-f07@kmutt.ac.th', name: 'Org A', passwordHash, role: Role.ORGANIZER },
    });
    organizerAId = orgA.id;

    const orgB = await prisma.user.create({
      data: { email: 'orgB-f07@kmutt.ac.th', name: 'Org B', passwordHash, role: Role.ORGANIZER },
    });

    const part = await prisma.user.create({
      data: { email: 'part-f07@kmutt.ac.th', name: 'Part F07', passwordHash, role: Role.PARTICIPANT },
    });
    participantId = part.id;

    organizerASid = crypto.randomBytes(32).toString('hex');
    await prisma.session.create({
      data: { id: organizerASid, userId: organizerAId, expiresAt: new Date(Date.now() + 8 * 3600 * 1000) },
    });

    organizerBSid = crypto.randomBytes(32).toString('hex');
    await prisma.session.create({
      data: { id: organizerBSid, userId: orgB.id, expiresAt: new Date(Date.now() + 8 * 3600 * 1000) },
    });

    participantSid = crypto.randomBytes(32).toString('hex');
    await prisma.session.create({
      data: { id: participantSid, userId: participantId, expiresAt: new Date(Date.now() + 8 * 3600 * 1000) },
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('TEST-F07-01: updates DRAFT and PUBLISHED event details via PATCH /api/events/:id', async () => {
    const start = new Date(Date.now() + 48 * 3600 * 1000);
    const end = new Date(start.getTime() + 2 * 3600 * 1000);
    const draft = await prisma.event.create({
      data: {
        title: 'Original Draft Title',
        description: 'Original desc',
        category: EventCategory.WORKSHOP,
        location: 'Room A',
        startAt: start,
        endAt: end,
        capacity: 10,
        status: EventStatus.DRAFT,
        organizerId: organizerAId,
      },
    });

    const res1 = await request(app)
      .patch(`/api/events/${draft.id}`)
      .set('Cookie', [`sid=${organizerASid}`])
      .send({ title: 'Updated Draft Title', location: 'Room B', capacity: 25 });
    expect(res1.status).toBe(200);
    expect(res1.body.event.title).toBe('Updated Draft Title');
    expect(res1.body.event.location).toBe('Room B');
    expect(res1.body.event.capacity).toBe(25);

    const pubRes = await request(app)
      .post(`/api/events/${draft.id}/publish`)
      .set('Cookie', [`sid=${organizerASid}`]);
    expect(pubRes.status).toBe(200);

    const newDeadline = new Date(start.getTime() - 3600 * 1000).toISOString();
    const res2 = await request(app)
      .patch(`/api/events/${draft.id}`)
      .set('Cookie', [`sid=${organizerASid}`])
      .send({ location: 'Auditorium', registrationDeadline: newDeadline });
    expect(res2.status).toBe(200);
    expect(res2.body.event.location).toBe('Auditorium');
    expect(res2.body.event.registrationDeadline).toBe(newDeadline);
  });

  it('TEST-F07-02: enforces BR-01, BR-02, and deadline bounds on PATCH /api/events/:id', async () => {
    const start = new Date(Date.now() + 48 * 3600 * 1000);
    const end = new Date(start.getTime() + 2 * 3600 * 1000);
    const pub = await prisma.event.create({
      data: {
        title: 'Bounded Published Event',
        description: 'Desc',
        category: EventCategory.SEMINAR,
        location: 'Room 1',
        startAt: start,
        endAt: end,
        capacity: 5,
        status: EventStatus.PUBLISHED,
        organizerId: organizerAId,
      },
    });

    const p2 = await prisma.user.create({
      data: { email: 'p2-f07@kmutt.ac.th', name: 'P2', passwordHash: 'h', role: Role.PARTICIPANT },
    });
    await prisma.registration.createMany({
      data: [
        { eventId: pub.id, userId: participantId },
        { eventId: pub.id, userId: p2.id },
      ],
    });

    const badCap = await request(app)
      .patch(`/api/events/${pub.id}`)
      .set('Cookie', [`sid=${organizerASid}`])
      .send({ capacity: 0 });
    expect(badCap.status).toBe(400);

    const belowActive = await request(app)
      .patch(`/api/events/${pub.id}`)
      .set('Cookie', [`sid=${organizerASid}`])
      .send({ capacity: 1 });
    expect(belowActive.status).toBe(409);

    const badEnd = await request(app)
      .patch(`/api/events/${pub.id}`)
      .set('Cookie', [`sid=${organizerASid}`])
      .send({ endAt: new Date(start.getTime() - 1000).toISOString() });
    expect(badEnd.status).toBe(400);

    const pastStart = await request(app)
      .patch(`/api/events/${pub.id}`)
      .set('Cookie', [`sid=${organizerASid}`])
      .send({ startAt: new Date(Date.now() - 3600 * 1000).toISOString() });
    expect(pastStart.status).toBe(400);
  });

  it('TEST-F07-03: closes PUBLISHED event (409 on DRAFT, new registrations, edit, and re-close)', async () => {
    const start = new Date(Date.now() + 48 * 3600 * 1000);
    const end = new Date(start.getTime() + 2 * 3600 * 1000);
    const draft = await prisma.event.create({
      data: {
        title: 'Draft Close Test',
        description: 'Desc',
        category: EventCategory.WORKSHOP,
        location: 'CB4',
        startAt: start,
        endAt: end,
        capacity: 10,
        status: EventStatus.DRAFT,
        organizerId: organizerAId,
      },
    });
    const pub = await prisma.event.create({
      data: {
        title: 'Published Close Test',
        description: 'Desc',
        category: EventCategory.SEMINAR,
        location: 'CB4',
        startAt: start,
        endAt: end,
        capacity: 10,
        status: EventStatus.PUBLISHED,
        organizerId: organizerAId,
      },
    });

    const closeDraft = await request(app)
      .post(`/api/events/${draft.id}/close`)
      .set('Cookie', [`sid=${organizerASid}`]);
    expect(closeDraft.status).toBe(409);

    const closePub = await request(app)
      .post(`/api/events/${pub.id}/close`)
      .set('Cookie', [`sid=${organizerASid}`]);
    expect(closePub.status).toBe(200);
    expect(closePub.body.event.status).toBe('CLOSED');

    const regClosed = await request(app)
      .post(`/api/events/${pub.id}/registrations`)
      .set('Cookie', [`sid=${participantSid}`]);
    expect(regClosed.status).toBe(409);

    const editClosed = await request(app)
      .patch(`/api/events/${pub.id}`)
      .set('Cookie', [`sid=${organizerASid}`])
      .send({ title: 'Should Fail' });
    expect(editClosed.status).toBe(409);

    const reclose = await request(app)
      .post(`/api/events/${pub.id}/close`)
      .set('Cookie', [`sid=${organizerASid}`]);
    expect(reclose.status).toBe(409);
  });

  it('TEST-F07-04: rejects PATCH and close for non-owner Organizer B (403), PARTICIPANT (403), and unauth (401)', async () => {
    const start = new Date(Date.now() + 48 * 3600 * 1000);
    const end = new Date(start.getTime() + 2 * 3600 * 1000);
    const pub = await prisma.event.create({
      data: {
        title: 'Org A Owned Event',
        description: 'Desc',
        category: EventCategory.WORKSHOP,
        location: 'Room 1',
        startAt: start,
        endAt: end,
        capacity: 10,
        status: EventStatus.PUBLISHED,
        organizerId: organizerAId,
      },
    });

    expect(
      (await request(app).patch(`/api/events/${pub.id}`).set('Cookie', [`sid=${organizerBSid}`]).send({ title: 'Hack' }))
        .status
    ).toBe(403);
    expect(
      (await request(app).post(`/api/events/${pub.id}/close`).set('Cookie', [`sid=${organizerBSid}`])).status
    ).toBe(403);

    expect(
      (await request(app).patch(`/api/events/${pub.id}`).set('Cookie', [`sid=${participantSid}`]).send({ title: 'Hack' }))
        .status
    ).toBe(403);
    expect(
      (await request(app).post(`/api/events/${pub.id}/close`).set('Cookie', [`sid=${participantSid}`])).status
    ).toBe(403);

    expect((await request(app).patch(`/api/events/${pub.id}`).send({ title: 'Hack' })).status).toBe(401);
    expect((await request(app).post(`/api/events/${pub.id}/close`)).status).toBe(401);
  });

  it('TEST-F07-05: filters GET /api/events by category, q, and availableOnly while excluding DRAFT', async () => {
    const start = new Date(Date.now() + 48 * 3600 * 1000);
    const end = new Date(start.getTime() + 2 * 3600 * 1000);

    await prisma.event.create({
      data: {
        title: 'Secret Cloud Draft',
        description: 'Hidden',
        category: EventCategory.SEMINAR,
        location: 'CB4',
        startAt: start,
        endAt: end,
        capacity: 10,
        status: EventStatus.DRAFT,
        organizerId: organizerAId,
      },
    });

    await prisma.event.create({
      data: {
        title: 'Docker Hands-On Lab',
        description: 'Container workshop',
        category: EventCategory.WORKSHOP,
        location: 'Lab 201',
        startAt: start,
        endAt: end,
        capacity: 5,
        status: EventStatus.PUBLISHED,
        organizerId: organizerAId,
      },
    });

    const fullSem = await prisma.event.create({
      data: {
        title: 'Cloud Architecture Seminar',
        description: 'Full event',
        category: EventCategory.SEMINAR,
        location: 'Auditorium',
        startAt: start,
        endAt: end,
        capacity: 1,
        status: EventStatus.PUBLISHED,
        organizerId: organizerAId,
      },
    });
    await prisma.registration.create({ data: { eventId: fullSem.id, userId: participantId } });

    await prisma.event.create({
      data: {
        title: 'Kubernetes Seminar',
        description: 'Open seats',
        category: EventCategory.SEMINAR,
        location: 'Room 303',
        startAt: start,
        endAt: end,
        capacity: 10,
        status: EventStatus.PUBLISHED,
        organizerId: organizerAId,
      },
    });

    const byCat = await request(app)
      .get('/api/events?category=SEMINAR')
      .set('Cookie', [`sid=${participantSid}`]);
    expect(byCat.status).toBe(200);
    expect(byCat.body.events.map((e: any) => e.title)).toEqual([
      'Cloud Architecture Seminar',
      'Kubernetes Seminar',
    ]);

    const byQuery = await request(app)
      .get('/api/events?q=docker')
      .set('Cookie', [`sid=${participantSid}`]);
    expect(byQuery.status).toBe(200);
    expect(byQuery.body.events.map((e: any) => e.title)).toEqual(['Docker Hands-On Lab']);

    const byAvail = await request(app)
      .get('/api/events?category=SEMINAR&availableOnly=true')
      .set('Cookie', [`sid=${participantSid}`]);
    expect(byAvail.status).toBe(200);
    expect(byAvail.body.events.map((e: any) => e.title)).toEqual(['Kubernetes Seminar']);

    const badCat = await request(app)
      .get('/api/events?category=INVALID')
      .set('Cookie', [`sid=${participantSid}`]);
    expect(badCat.status).toBe(400);
  });
});
