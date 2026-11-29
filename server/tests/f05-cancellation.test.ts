import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { app } from '../src/app.js';
import { prisma } from '../src/db.js';
import { EventCategory, EventStatus, Role } from '@prisma/client';

describe('F-05: Participant Registration Cancellation and Seat Release', () => {
  let organizerId: string;
  let organizerSid: string;
  let participantAId: string;
  let participantASid: string;
  let participantBId: string;
  let participantBSid: string;
  let futureEventId: string;

  beforeEach(async () => {
    await prisma.session.deleteMany();
    await prisma.registration.deleteMany();
    await prisma.event.deleteMany();
    await prisma.user.deleteMany();

    const passwordHash = await bcrypt.hash('Password123!', 10);

    const org = await prisma.user.create({
      data: { email: 'org-f05@kmutt.ac.th', name: 'Org F05', passwordHash, role: Role.ORGANIZER },
    });
    organizerId = org.id;

    const pA = await prisma.user.create({
      data: { email: 'partA-f05@kmutt.ac.th', name: 'Part A', passwordHash, role: Role.PARTICIPANT },
    });
    participantAId = pA.id;

    const pB = await prisma.user.create({
      data: { email: 'partB-f05@kmutt.ac.th', name: 'Part B', passwordHash, role: Role.PARTICIPANT },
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
        title: 'F05 Future Workshop',
        description: 'Cancellation test workshop',
        category: EventCategory.WORKSHOP,
        location: 'Room 101',
        startAt: new Date(Date.now() + 48 * 3600 * 1000),
        endAt: new Date(Date.now() + 50 * 3600 * 1000),
        capacity: 2,
        status: EventStatus.PUBLISHED,
        organizerId,
      },
    });
    futureEventId = event.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('TEST-F05-01: cancels ACTIVE registration, restores remainingSeats, updates roster and /registrations/me', async () => {
    const regRes = await request(app)
      .post(`/api/events/${futureEventId}/registrations`)
      .set('Cookie', [`sid=${participantASid}`]);
    expect(regRes.status).toBe(201);
    const regId = regRes.body.registration.id;

    const cancelRes = await request(app)
      .post(`/api/registrations/${regId}/cancel`)
      .set('Cookie', [`sid=${participantASid}`]);
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.registration.status).toBe('CANCELLED');
    expect(cancelRes.body.registration.cancelledAt).toBeTruthy();

    const eventRes = await request(app)
      .get(`/api/events/${futureEventId}`)
      .set('Cookie', [`sid=${participantASid}`]);
    expect(eventRes.status).toBe(200);
    expect(eventRes.body.event.remainingSeats).toBe(2);

    const rosterRes = await request(app)
      .get(`/api/events/${futureEventId}/registrations`)
      .set('Cookie', [`sid=${organizerSid}`]);
    expect(rosterRes.status).toBe(200);
    expect(rosterRes.body.event.activeRegistrationsCount).toBe(0);
    expect(rosterRes.body.registrations).toHaveLength(0);

    const myRes = await request(app)
      .get('/api/registrations/me')
      .set('Cookie', [`sid=${participantASid}`]);
    expect(myRes.status).toBe(200);
    expect(myRes.body.registrations).toHaveLength(1);
    expect(myRes.body.registrations[0].status).toBe('CANCELLED');
    expect(myRes.body.registrations[0].cancelledAt).toBeTruthy();
  });

  it('TEST-F05-02: rejects double cancellation with 409 Conflict without double-restoring seats', async () => {
    const regRes = await request(app)
      .post(`/api/events/${futureEventId}/registrations`)
      .set('Cookie', [`sid=${participantASid}`]);
    const regId = regRes.body.registration.id;

    const first = await request(app)
      .post(`/api/registrations/${regId}/cancel`)
      .set('Cookie', [`sid=${participantASid}`]);
    expect(first.status).toBe(200);

    const second = await request(app)
      .post(`/api/registrations/${regId}/cancel`)
      .set('Cookie', [`sid=${participantASid}`]);
    expect(second.status).toBe(409);

    const eventRes = await request(app)
      .get(`/api/events/${futureEventId}`)
      .set('Cookie', [`sid=${participantASid}`]);
    expect(eventRes.body.event.remainingSeats).toBe(2);
  });

  it('TEST-F05-03: rejects cancellation after event startAt with 409 Conflict', async () => {
    const pastEvent = await prisma.event.create({
      data: {
        title: 'F05 Started Event',
        description: 'Already started',
        category: EventCategory.SEMINAR,
        location: 'Room 202',
        startAt: new Date(Date.now() - 3600 * 1000),
        endAt: new Date(Date.now() + 3600 * 1000),
        capacity: 5,
        status: EventStatus.PUBLISHED,
        organizerId,
      },
    });
    const reg = await prisma.registration.create({
      data: { eventId: pastEvent.id, userId: participantAId },
    });

    const cancelRes = await request(app)
      .post(`/api/registrations/${reg.id}/cancel`)
      .set('Cookie', [`sid=${participantASid}`]);
    expect(cancelRes.status).toBe(409);

    const dbReg = await prisma.registration.findUnique({ where: { id: reg.id } });
    expect(dbReg?.status).toBe('ACTIVE');
  });

  it('TEST-F05-04: allows re-registration after cancellation (AD-05) while blocking duplicate ACTIVE (BR-05)', async () => {
    const reg1 = await request(app)
      .post(`/api/events/${futureEventId}/registrations`)
      .set('Cookie', [`sid=${participantASid}`]);
    expect(reg1.status).toBe(201);

    const cancel = await request(app)
      .post(`/api/registrations/${reg1.body.registration.id}/cancel`)
      .set('Cookie', [`sid=${participantASid}`]);
    expect(cancel.status).toBe(200);

    const rereg = await request(app)
      .post(`/api/events/${futureEventId}/registrations`)
      .set('Cookie', [`sid=${participantASid}`]);
    expect(rereg.status).toBe(201);
    expect(rereg.body.registration.status).toBe('ACTIVE');

    const dup = await request(app)
      .post(`/api/events/${futureEventId}/registrations`)
      .set('Cookie', [`sid=${participantASid}`]);
    expect(dup.status).toBe(409);
  });

  it('TEST-F05-05: serializes concurrent registrations for seat released by cancellation', async () => {
    const oneSeatEvent = await prisma.event.create({
      data: {
        title: 'F05 Concurrency After Cancel',
        description: '1 seat',
        category: EventCategory.WORKSHOP,
        location: 'Lab 1',
        startAt: new Date(Date.now() + 48 * 3600 * 1000),
        endAt: new Date(Date.now() + 50 * 3600 * 1000),
        capacity: 1,
        status: EventStatus.PUBLISHED,
        organizerId,
      },
    });

    const regA = await request(app)
      .post(`/api/events/${oneSeatEvent.id}/registrations`)
      .set('Cookie', [`sid=${participantASid}`]);
    expect(regA.status).toBe(201);

    const cancelA = await request(app)
      .post(`/api/registrations/${regA.body.registration.id}/cancel`)
      .set('Cookie', [`sid=${participantASid}`]);
    expect(cancelA.status).toBe(200);

    const passwordHash = await bcrypt.hash('Password123!', 10);
    const sessions: string[] = [participantBSid];
    for (let i = 1; i <= 4; i++) {
      const u = await prisma.user.create({
        data: { email: `racer${i}@kmutt.ac.th`, name: `Racer ${i}`, passwordHash, role: Role.PARTICIPANT },
      });
      const sid = crypto.randomBytes(32).toString('hex');
      await prisma.session.create({
        data: { id: sid, userId: u.id, expiresAt: new Date(Date.now() + 8 * 3600 * 1000) },
      });
      sessions.push(sid);
    }

    const results = await Promise.all(
      sessions.map((sid) =>
        request(app)
          .post(`/api/events/${oneSeatEvent.id}/registrations`)
          .set('Cookie', [`sid=${sid}`])
      )
    );
    const statuses = results.map((r) => r.status);
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(4);
  });

  it('TEST-F05-06: blocks non-owner PARTICIPANT (403), ORGANIZER (403), and unauthenticated (401)', async () => {
    const regA = await request(app)
      .post(`/api/events/${futureEventId}/registrations`)
      .set('Cookie', [`sid=${participantASid}`]);
    const regId = regA.body.registration.id;

    const resB = await request(app)
      .post(`/api/registrations/${regId}/cancel`)
      .set('Cookie', [`sid=${participantBSid}`]);
    expect(resB.status).toBe(403);

    const resOrg = await request(app)
      .post(`/api/registrations/${regId}/cancel`)
      .set('Cookie', [`sid=${organizerSid}`]);
    expect(resOrg.status).toBe(403);

    const resUnauth = await request(app).post(`/api/registrations/${regId}/cancel`);
    expect(resUnauth.status).toBe(401);

    const dbReg = await prisma.registration.findUnique({ where: { id: regId } });
    expect(dbReg?.status).toBe('ACTIVE');
  });
});
