import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { app } from '../src/app.js';
import { prisma } from '../src/db.js';
import { EventCategory, Role } from '@prisma/client';

describe('F-06: Event Registration Deadline Enforcement', () => {
  let organizerSid: string;
  let participantSid: string;

  beforeEach(async () => {
    await prisma.session.deleteMany();
    await prisma.registration.deleteMany();
    await prisma.event.deleteMany();
    await prisma.user.deleteMany();

    const passwordHash = await bcrypt.hash('Password123!', 10);
    const org = await prisma.user.create({
      data: { email: 'org-f06@kmutt.ac.th', name: 'Org F06', passwordHash, role: Role.ORGANIZER },
    });
    const part = await prisma.user.create({
      data: { email: 'part-f06@kmutt.ac.th', name: 'Part F06', passwordHash, role: Role.PARTICIPANT },
    });

    organizerSid = crypto.randomBytes(32).toString('hex');
    await prisma.session.create({
      data: { id: organizerSid, userId: org.id, expiresAt: new Date(Date.now() + 8 * 3600 * 1000) },
    });

    participantSid = crypto.randomBytes(32).toString('hex');
    await prisma.session.create({
      data: { id: participantSid, userId: part.id, expiresAt: new Date(Date.now() + 8 * 3600 * 1000) },
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('TEST-F06-01: accepts optional/valid registrationDeadline <= startAt and rejects > startAt or invalid date with 400', async () => {
    const start = new Date(Date.now() + 48 * 3600 * 1000);
    const end = new Date(start.getTime() + 2 * 3600 * 1000);

    // (a) valid deadline < startAt
    const beforeStart = new Date(start.getTime() - 3600 * 1000).toISOString();
    const resA = await request(app)
      .post('/api/events')
      .set('Cookie', [`sid=${organizerSid}`])
      .send({
        title: 'F06 Valid Before',
        description: 'Valid deadline',
        category: EventCategory.WORKSHOP,
        location: 'CB4-101',
        startAt: start.toISOString(),
        endAt: end.toISOString(),
        capacity: 10,
        registrationDeadline: beforeStart,
      });
    expect(resA.status).toBe(201);
    expect(resA.body.event.registrationDeadline).toBe(beforeStart);

    // (b) valid deadline === startAt
    const resB = await request(app)
      .post('/api/events')
      .set('Cookie', [`sid=${organizerSid}`])
      .send({
        title: 'F06 Equal Start',
        description: 'Equal deadline',
        category: EventCategory.SEMINAR,
        location: 'CB4-102',
        startAt: start.toISOString(),
        endAt: end.toISOString(),
        capacity: 10,
        registrationDeadline: start.toISOString(),
      });
    expect(resB.status).toBe(201);
    expect(resB.body.event.registrationDeadline).toBe(start.toISOString());

    // (c) omitted -> null
    const resC = await request(app)
      .post('/api/events')
      .set('Cookie', [`sid=${organizerSid}`])
      .send({
        title: 'F06 Omitted',
        description: 'No deadline',
        category: EventCategory.WORKSHOP,
        location: 'CB4-103',
        startAt: start.toISOString(),
        endAt: end.toISOString(),
        capacity: 10,
      });
    expect(resC.status).toBe(201);
    expect(resC.body.event.registrationDeadline).toBeNull();

    // (d) deadline > startAt -> 400
    const afterStart = new Date(start.getTime() + 3600 * 1000).toISOString();
    const resD = await request(app)
      .post('/api/events')
      .set('Cookie', [`sid=${organizerSid}`])
      .send({
        title: 'F06 After Start',
        description: 'Invalid',
        category: EventCategory.WORKSHOP,
        location: 'CB4-104',
        startAt: start.toISOString(),
        endAt: end.toISOString(),
        capacity: 10,
        registrationDeadline: afterStart,
      });
    expect(resD.status).toBe(400);

    // (e) invalid date -> 400
    const resE = await request(app)
      .post('/api/events')
      .set('Cookie', [`sid=${organizerSid}`])
      .send({
        title: 'F06 Bad Date',
        description: 'Invalid',
        category: EventCategory.WORKSHOP,
        location: 'CB4-105',
        startAt: start.toISOString(),
        endAt: end.toISOString(),
        capacity: 10,
        registrationDeadline: 'not-a-date',
      });
    expect(resE.status).toBe(400);
  });

  it('TEST-F06-02: rejects publishing DRAFT event when registrationDeadline <= now even if startAt > now', async () => {
    const start = new Date(Date.now() + 48 * 3600 * 1000);
    const end = new Date(start.getTime() + 2 * 3600 * 1000);
    const pastDeadline = new Date(Date.now() - 3600 * 1000);

    const createRes = await request(app)
      .post('/api/events')
      .set('Cookie', [`sid=${organizerSid}`])
      .send({
        title: 'F06 Past Deadline Draft',
        description: 'Should not publish',
        category: EventCategory.WORKSHOP,
        location: 'CB4-101',
        startAt: start.toISOString(),
        endAt: end.toISOString(),
        capacity: 10,
        registrationDeadline: pastDeadline.toISOString(),
      });
    expect(createRes.status).toBe(201);

    const pubRes = await request(app)
      .post(`/api/events/${createRes.body.event.id}/publish`)
      .set('Cookie', [`sid=${organizerSid}`]);
    expect(pubRes.status).toBe(400);

    const dbEvent = await prisma.event.findUnique({ where: { id: createRes.body.event.id } });
    expect(dbEvent?.status).toBe('DRAFT');
  });

  it('TEST-F06-03: rejects registration with 409 Conflict after registrationDeadline passes', async () => {
    const start = new Date(Date.now() + 48 * 3600 * 1000);
    const end = new Date(start.getTime() + 2 * 3600 * 1000);
    const shortDeadline = new Date(Date.now() + 300);

    const createRes = await request(app)
      .post('/api/events')
      .set('Cookie', [`sid=${organizerSid}`])
      .send({
        title: 'F06 Late Register',
        description: 'Deadline expires soon',
        category: EventCategory.WORKSHOP,
        location: 'CB4-101',
        startAt: start.toISOString(),
        endAt: end.toISOString(),
        capacity: 10,
        registrationDeadline: shortDeadline.toISOString(),
      });
    expect(createRes.status).toBe(201);
    const eventId = createRes.body.event.id;

    const pubRes = await request(app)
      .post(`/api/events/${eventId}/publish`)
      .set('Cookie', [`sid=${organizerSid}`]);
    expect(pubRes.status).toBe(200);

    await new Promise((r) => setTimeout(r, 400));

    const regRes = await request(app)
      .post(`/api/events/${eventId}/registrations`)
      .set('Cookie', [`sid=${participantSid}`]);
    expect(regRes.status).toBe(409);

    const count = await prisma.registration.count({ where: { eventId } });
    expect(count).toBe(0);
  });

  it('TEST-F06-04: rejects cancellation with 409 Conflict after registrationDeadline passes', async () => {
    const start = new Date(Date.now() + 48 * 3600 * 1000);
    const end = new Date(start.getTime() + 2 * 3600 * 1000);
    const shortDeadline = new Date(Date.now() + 450);

    const createRes = await request(app)
      .post('/api/events')
      .set('Cookie', [`sid=${organizerSid}`])
      .send({
        title: 'F06 Late Cancel',
        description: 'Register before deadline, cancel after',
        category: EventCategory.WORKSHOP,
        location: 'CB4-101',
        startAt: start.toISOString(),
        endAt: end.toISOString(),
        capacity: 10,
        registrationDeadline: shortDeadline.toISOString(),
      });
    expect(createRes.status).toBe(201);
    const eventId = createRes.body.event.id;

    await request(app).post(`/api/events/${eventId}/publish`).set('Cookie', [`sid=${organizerSid}`]);

    const regRes = await request(app)
      .post(`/api/events/${eventId}/registrations`)
      .set('Cookie', [`sid=${participantSid}`]);
    expect(regRes.status).toBe(201);
    const regId = regRes.body.registration.id;

    await new Promise((r) => setTimeout(r, 550));

    const cancelRes = await request(app)
      .post(`/api/registrations/${regId}/cancel`)
      .set('Cookie', [`sid=${participantSid}`]);
    expect(cancelRes.status).toBe(409);

    const dbReg = await prisma.registration.findUnique({ where: { id: regId } });
    expect(dbReg?.status).toBe('ACTIVE');
  });

  it('TEST-F06-05: allows registration and cancellation before registrationDeadline passes', async () => {
    const start = new Date(Date.now() + 48 * 3600 * 1000);
    const end = new Date(start.getTime() + 2 * 3600 * 1000);
    const futureDeadline = new Date(Date.now() + 24 * 3600 * 1000);

    const createRes = await request(app)
      .post('/api/events')
      .set('Cookie', [`sid=${organizerSid}`])
      .send({
        title: 'F06 On Time',
        description: 'Both register and cancel succeed',
        category: EventCategory.SEMINAR,
        location: 'CB4-101',
        startAt: start.toISOString(),
        endAt: end.toISOString(),
        capacity: 10,
        registrationDeadline: futureDeadline.toISOString(),
      });
    expect(createRes.status).toBe(201);
    const eventId = createRes.body.event.id;

    await request(app).post(`/api/events/${eventId}/publish`).set('Cookie', [`sid=${organizerSid}`]);

    const regRes = await request(app)
      .post(`/api/events/${eventId}/registrations`)
      .set('Cookie', [`sid=${participantSid}`]);
    expect(regRes.status).toBe(201);

    const cancelRes = await request(app)
      .post(`/api/registrations/${regRes.body.registration.id}/cancel`)
      .set('Cookie', [`sid=${participantSid}`]);
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.registration.status).toBe('CANCELLED');
  });
});
