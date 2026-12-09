import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { app } from '../src/app.js';
import { prisma } from '../src/db.js';
import { EventCategory, EventStatus, RegistrationStatus, Role } from '@prisma/client';

describe('F-08: Participant On-Site Check-In and Attendance Recording', () => {
  let organizerAId: string;
  let organizerBId: string;
  let participantId: string;
  let organizerASid: string;
  let organizerBSid: string;
  let participantSid: string;
  let eventAId: string;
  let eventBId: string;
  let draftEventId: string;
  let activeRegAId: string;
  let cancelledRegAId: string;
  let activeRegBId: string;

  beforeEach(async () => {
    await prisma.session.deleteMany();
    await prisma.registration.deleteMany();
    await prisma.event.deleteMany();
    await prisma.user.deleteMany();

    const passwordHash = await bcrypt.hash('Password123!', 10);

    const orgA = await prisma.user.create({
      data: { email: 'orga.f08@kmutt.ac.th', name: 'Organizer A', passwordHash, role: Role.ORGANIZER },
    });
    organizerAId = orgA.id;

    const orgB = await prisma.user.create({
      data: { email: 'orgb.f08@kmutt.ac.th', name: 'Organizer B', passwordHash, role: Role.ORGANIZER },
    });
    organizerBId = orgB.id;

    const p1 = await prisma.user.create({
      data: { email: 'p1.f08@kmutt.ac.th', name: 'Participant 1', passwordHash, role: Role.PARTICIPANT },
    });
    participantId = p1.id;

    const p2 = await prisma.user.create({
      data: { email: 'p2.f08@kmutt.ac.th', name: 'Participant 2', passwordHash, role: Role.PARTICIPANT },
    });

    organizerASid = crypto.randomBytes(32).toString('hex');
    organizerBSid = crypto.randomBytes(32).toString('hex');
    participantSid = crypto.randomBytes(32).toString('hex');
    const futureExpiry = new Date(Date.now() + 8 * 3600 * 1000);

    await prisma.session.createMany({
      data: [
        { id: organizerASid, userId: organizerAId, expiresAt: futureExpiry },
        { id: organizerBSid, userId: organizerBId, expiresAt: futureExpiry },
        { id: participantSid, userId: participantId, expiresAt: futureExpiry },
      ],
    });

    const start = new Date(Date.now() + 24 * 3600 * 1000);
    const end = new Date(start.getTime() + 2 * 3600 * 1000);

    const eventA = await prisma.event.create({
      data: {
        title: 'F08 Check-In Workshop A',
        description: 'Workshop A',
        category: EventCategory.WORKSHOP,
        location: 'Lab 1',
        startAt: start,
        endAt: end,
        capacity: 30,
        status: EventStatus.PUBLISHED,
        organizerId: organizerAId,
      },
    });
    eventAId = eventA.id;

    const eventB = await prisma.event.create({
      data: {
        title: 'F08 Check-In Seminar B',
        description: 'Seminar B',
        category: EventCategory.SEMINAR,
        location: 'Room 202',
        startAt: new Date(start.getTime() + 5 * 3600 * 1000),
        endAt: new Date(end.getTime() + 5 * 3600 * 1000),
        capacity: 30,
        status: EventStatus.PUBLISHED,
        organizerId: organizerAId,
      },
    });
    eventBId = eventB.id;

    const draftEvent = await prisma.event.create({
      data: {
        title: 'F08 Draft Event',
        description: 'Draft',
        category: EventCategory.WORKSHOP,
        location: 'Room 303',
        startAt: new Date(start.getTime() + 24 * 3600 * 1000),
        endAt: new Date(end.getTime() + 24 * 3600 * 1000),
        capacity: 20,
        status: EventStatus.DRAFT,
        organizerId: organizerAId,
      },
    });
    draftEventId = draftEvent.id;

    const regA = await prisma.registration.create({
      data: { eventId: eventAId, userId: participantId, status: RegistrationStatus.ACTIVE },
    });
    activeRegAId = regA.id;

    const regCancelled = await prisma.registration.create({
      data: {
        eventId: eventAId,
        userId: p2.id,
        status: RegistrationStatus.CANCELLED,
        cancelledAt: new Date(),
      },
    });
    cancelledRegAId = regCancelled.id;

    const regB = await prisma.registration.create({
      data: { eventId: eventBId, userId: participantId, status: RegistrationStatus.ACTIVE },
    });
    activeRegBId = regB.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('TEST-F08-01: marks ACTIVE registration PRESENT, reflects in roster, and toggles to ABSENT', async () => {
    const presentRes = await request(app)
      .patch(`/api/events/${eventAId}/registrations/${activeRegAId}/attendance`)
      .set('Cookie', `sid=${organizerASid}`)
      .send({ attendanceStatus: 'PRESENT' });

    expect(presentRes.status).toBe(200);
    expect(presentRes.body.registration.attendanceStatus).toBe('PRESENT');
    expect(presentRes.body.registration.checkedInAt).toBeTruthy();
    expect(presentRes.body.registration.checkedInBy).toBe(organizerAId);

    const rosterRes = await request(app)
      .get(`/api/events/${eventAId}/registrations`)
      .set('Cookie', `sid=${organizerASid}`);

    expect(rosterRes.status).toBe(200);
    expect(rosterRes.body.registrations).toHaveLength(1);
    expect(rosterRes.body.registrations[0].attendanceStatus).toBe('PRESENT');
    expect(rosterRes.body.registrations[0].checkedInBy).toBe(organizerAId);

    const absentRes = await request(app)
      .patch(`/api/events/${eventAId}/registrations/${activeRegAId}/attendance`)
      .set('Cookie', `sid=${organizerASid}`)
      .send({ attendanceStatus: 'ABSENT' });

    expect(absentRes.status).toBe(200);
    expect(absentRes.body.registration.attendanceStatus).toBe('ABSENT');

    // AC-F08-01: Also permitted on CLOSED events
    const closeRes = await request(app)
      .post(`/api/events/${eventAId}/close`)
      .set('Cookie', `sid=${organizerASid}`);
    expect(closeRes.status).toBe(200);

    const closedPresentRes = await request(app)
      .patch(`/api/events/${eventAId}/registrations/${activeRegAId}/attendance`)
      .set('Cookie', `sid=${organizerASid}`)
      .send({ attendanceStatus: 'PRESENT' });
    expect(closedPresentRes.status).toBe(200);
    expect(closedPresentRes.body.registration.attendanceStatus).toBe('PRESENT');
  });

  it('TEST-F08-02: rejects invalid attendanceStatus values with 400 Bad Request', async () => {
    for (const payload of [{ attendanceStatus: 'LATE' }, { attendanceStatus: 'UNMARKED' }, {}]) {
      const res = await request(app)
        .patch(`/api/events/${eventAId}/registrations/${activeRegAId}/attendance`)
        .set('Cookie', `sid=${organizerASid}`)
        .send(payload);
      expect(res.status).toBe(400);
    }
  });

  it('TEST-F08-03: rejects attendance on CANCELLED registration or DRAFT event with 409 Conflict', async () => {
    const cancelledRes = await request(app)
      .patch(`/api/events/${eventAId}/registrations/${cancelledRegAId}/attendance`)
      .set('Cookie', `sid=${organizerASid}`)
      .send({ attendanceStatus: 'PRESENT' });
    expect(cancelledRes.status).toBe(409);

    const draftRes = await request(app)
      .patch(`/api/events/${draftEventId}/registrations/${activeRegAId}/attendance`)
      .set('Cookie', `sid=${organizerASid}`)
      .send({ attendanceStatus: 'PRESENT' });
    expect(draftRes.status).toBe(409);
  });

  it('TEST-F08-04: rejects non-owner Organizer B (403), PARTICIPANT (403), and unauthenticated (401)', async () => {
    const orgBRes = await request(app)
      .patch(`/api/events/${eventAId}/registrations/${activeRegAId}/attendance`)
      .set('Cookie', `sid=${organizerBSid}`)
      .send({ attendanceStatus: 'PRESENT' });
    expect(orgBRes.status).toBe(403);

    const partRes = await request(app)
      .patch(`/api/events/${eventAId}/registrations/${activeRegAId}/attendance`)
      .set('Cookie', `sid=${participantSid}`)
      .send({ attendanceStatus: 'PRESENT' });
    expect(partRes.status).toBe(403);

    const unauthRes = await request(app)
      .patch(`/api/events/${eventAId}/registrations/${activeRegAId}/attendance`)
      .send({ attendanceStatus: 'PRESENT' });
    expect(unauthRes.status).toBe(401);
  });

  it('TEST-F08-05: rejects cross-event registration ID mismatch with 404 Not Found', async () => {
    const res = await request(app)
      .patch(`/api/events/${eventAId}/registrations/${activeRegBId}/attendance`)
      .set('Cookie', `sid=${organizerASid}`)
      .send({ attendanceStatus: 'PRESENT' });
    expect(res.status).toBe(404);
  });
});
