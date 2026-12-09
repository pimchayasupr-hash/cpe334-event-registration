import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { app } from '../src/app.js';
import { prisma } from '../src/db.js';
import { EventCategory, EventStatus, RegistrationStatus, Role } from '@prisma/client';

describe('F-09: Event Attendance Summary and Participation Rate Reporting', () => {
  let organizerAId: string;
  let organizerBId: string;
  let organizerASid: string;
  let organizerBSid: string;
  let participantSid: string;
  let emptyEventId: string;
  let mixedEventId: string;
  let participantIds: string[] = [];

  beforeEach(async () => {
    await prisma.session.deleteMany();
    await prisma.registration.deleteMany();
    await prisma.event.deleteMany();
    await prisma.user.deleteMany();
    participantIds = [];

    const passwordHash = await bcrypt.hash('Password123!', 10);

    const orgA = await prisma.user.create({
      data: { email: 'orga.f09@kmutt.ac.th', name: 'Organizer A', passwordHash, role: Role.ORGANIZER },
    });
    organizerAId = orgA.id;

    const orgB = await prisma.user.create({
      data: { email: 'orgb.f09@kmutt.ac.th', name: 'Organizer B', passwordHash, role: Role.ORGANIZER },
    });
    organizerBId = orgB.id;

    for (let i = 1; i <= 5; i++) {
      const p = await prisma.user.create({
        data: { email: `p${i}.f09@kmutt.ac.th`, name: `Participant ${i}`, passwordHash, role: Role.PARTICIPANT },
      });
      participantIds.push(p.id);
    }

    organizerASid = crypto.randomBytes(32).toString('hex');
    organizerBSid = crypto.randomBytes(32).toString('hex');
    participantSid = crypto.randomBytes(32).toString('hex');
    const futureExpiry = new Date(Date.now() + 8 * 3600 * 1000);

    await prisma.session.createMany({
      data: [
        { id: organizerASid, userId: organizerAId, expiresAt: futureExpiry },
        { id: organizerBSid, userId: organizerBId, expiresAt: futureExpiry },
        { id: participantSid, userId: participantIds[0], expiresAt: futureExpiry },
      ],
    });

    const start = new Date(Date.now() + 24 * 3600 * 1000);
    const end = new Date(start.getTime() + 2 * 3600 * 1000);

    const emptyEvent = await prisma.event.create({
      data: {
        title: 'F09 Empty Event',
        description: 'Zero registrations',
        category: EventCategory.SEMINAR,
        location: 'Hall A',
        startAt: start,
        endAt: end,
        capacity: 20,
        status: EventStatus.PUBLISHED,
        organizerId: organizerAId,
      },
    });
    emptyEventId = emptyEvent.id;

    const mixedEvent = await prisma.event.create({
      data: {
        title: 'F09 Mixed Attendance Workshop',
        description: 'Mixed statuses',
        category: EventCategory.WORKSHOP,
        location: 'Lab 4',
        startAt: new Date(start.getTime() + 4 * 3600 * 1000),
        endAt: new Date(end.getTime() + 4 * 3600 * 1000),
        capacity: 10,
        status: EventStatus.PUBLISHED,
        organizerId: organizerAId,
      },
    });
    mixedEventId = mixedEvent.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('TEST-F09-01: returns zeroed summary and attendanceRate 0 when event has 0 registrations', async () => {
    const res = await request(app)
      .get(`/api/events/${emptyEventId}/summary`)
      .set('Cookie', `sid=${organizerASid}`);

    expect(res.status).toBe(200);
    expect(res.body.summary).toEqual({
      eventId: emptyEventId,
      title: 'F09 Empty Event',
      status: EventStatus.PUBLISHED,
      capacity: 20,
      remainingSeats: 20,
      activeRegistrationsCount: 0,
      cancelledRegistrationsCount: 0,
      presentCount: 0,
      absentCount: 0,
      unmarkedCount: 0,
      attendanceRate: 0,
    });
  });

  it('TEST-F09-02: computes accurate counts and attendanceRate excluding CANCELLED and counting UNMARKED in denominator', async () => {
    const reg1 = await prisma.registration.create({
      data: { eventId: mixedEventId, userId: participantIds[0], status: RegistrationStatus.ACTIVE },
    });
    const reg2 = await prisma.registration.create({
      data: { eventId: mixedEventId, userId: participantIds[1], status: RegistrationStatus.ACTIVE },
    });
    await prisma.registration.create({
      data: { eventId: mixedEventId, userId: participantIds[2], status: RegistrationStatus.ACTIVE },
    });
    await prisma.registration.createMany({
      data: [
        { eventId: mixedEventId, userId: participantIds[3], status: RegistrationStatus.CANCELLED, cancelledAt: new Date() },
        { eventId: mixedEventId, userId: participantIds[4], status: RegistrationStatus.CANCELLED, cancelledAt: new Date() },
      ],
    });

    const pRes = await request(app)
      .patch(`/api/events/${mixedEventId}/registrations/${reg1.id}/attendance`)
      .set('Cookie', `sid=${organizerASid}`)
      .send({ attendanceStatus: 'PRESENT' });
    expect(pRes.status).toBe(200);

    const aRes = await request(app)
      .patch(`/api/events/${mixedEventId}/registrations/${reg2.id}/attendance`)
      .set('Cookie', `sid=${organizerASid}`)
      .send({ attendanceStatus: 'ABSENT' });
    expect(aRes.status).toBe(200);

    const res = await request(app)
      .get(`/api/events/${mixedEventId}/summary`)
      .set('Cookie', `sid=${organizerASid}`);

    expect(res.status).toBe(200);
    expect(res.body.summary).toEqual({
      eventId: mixedEventId,
      title: 'F09 Mixed Attendance Workshop',
      status: EventStatus.PUBLISHED,
      capacity: 10,
      remainingSeats: 7,
      activeRegistrationsCount: 3,
      cancelledRegistrationsCount: 2,
      presentCount: 1,
      absentCount: 1,
      unmarkedCount: 1,
      attendanceRate: 33.33,
    });
  });

  it('TEST-F09-03: rejects non-owner Organizer B (403), PARTICIPANT (403), unauth (401), and unknown UUID (404)', async () => {
    const orgBRes = await request(app)
      .get(`/api/events/${emptyEventId}/summary`)
      .set('Cookie', `sid=${organizerBSid}`);
    expect(orgBRes.status).toBe(403);

    const partRes = await request(app)
      .get(`/api/events/${emptyEventId}/summary`)
      .set('Cookie', `sid=${participantSid}`);
    expect(partRes.status).toBe(403);

    const unauthRes = await request(app).get(`/api/events/${emptyEventId}/summary`);
    expect(unauthRes.status).toBe(401);

    const notFoundRes = await request(app)
      .get('/api/events/00000000-0000-0000-0000-000000000000/summary')
      .set('Cookie', `sid=${organizerASid}`);
    expect(notFoundRes.status).toBe(404);
  });
});
