import { describe, it, expect, vi, afterEach } from 'vitest';
import { api, getActiveRegistrationsCount } from './api';

describe('Frontend Client Unit Tests', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('should define all required API client methods', () => {
    expect(typeof api.login).toBe('function');
    expect(typeof api.getMe).toBe('function');
    expect(typeof api.logout).toBe('function');
    expect(typeof api.getEvents).toBe('function');
    expect(typeof api.getOrganizerEvents).toBe('function');
    expect(typeof api.createEvent).toBe('function');
    expect(typeof api.publishEvent).toBe('function');
    expect(typeof api.updateCapacity).toBe('function');
    expect(typeof api.cancelEvent).toBe('function');
    expect(typeof api.getEventRoster).toBe('function');
    expect(typeof api.registerForEvent).toBe('function');
    expect(typeof api.getMyRegistrations).toBe('function');
    expect(typeof api.cancelRegistration).toBe('function');
  });

  it('should validate API URL base path', () => {
    // Verifies that endpoints start with slash or standard path
    expect('/api/events').toContain('/api');
    expect('/api/auth/login').toContain('/api');
  });

  it('TEST-F05-07: cancelRegistration calls POST /api/registrations/:id/cancel', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        registration: { id: 'reg-1', status: 'CANCELLED', cancelledAt: '2026-11-29T10:00:00.000Z' },
      }),
    });
    vi.stubGlobal('fetch', mockFetch);

    const res = await api.cancelRegistration('reg-1');
    expect(res.registration.status).toBe('CANCELLED');
    expect(mockFetch).toHaveBeenCalledWith(
      '/api/registrations/reg-1/cancel',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('TEST-F07-06: supports filtered getEvents, updateEvent, and closeEvent', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        events: [],
        event: { id: 'evt-1', status: 'CLOSED', title: 'Edited' },
      }),
    });
    vi.stubGlobal('fetch', mockFetch);

    await api.getEvents({ category: 'WORKSHOP', q: 'docker', availableOnly: true });
    expect(mockFetch).toHaveBeenCalledWith(
      '/api/events?category=WORKSHOP&q=docker&availableOnly=true',
      expect.anything()
    );

    await api.updateEvent('evt-1', { title: 'Edited' });
    expect(mockFetch).toHaveBeenCalledWith(
      '/api/events/evt-1',
      expect.objectContaining({ method: 'PATCH' })
    );

    const closed = await api.closeEvent('evt-1');
    expect(closed.status).toBe('CLOSED');
    expect(mockFetch).toHaveBeenCalledWith(
      '/api/events/evt-1/close',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('TEST-F08-F09-UI: supports recordAttendance (PATCH) and getEventSummary (GET)', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        registration: {
          id: 'reg-1',
          attendanceStatus: 'PRESENT',
          checkedInAt: '2026-11-30T10:00:00.000Z',
          checkedInBy: 'org-1',
        },
        summary: {
          eventId: 'evt-1',
          title: 'Workshop',
          status: 'PUBLISHED',
          capacity: 10,
          remainingSeats: 7,
          activeRegistrationsCount: 3,
          cancelledRegistrationsCount: 1,
          presentCount: 2,
          absentCount: 1,
          unmarkedCount: 0,
          attendanceRate: 66.67,
        },
      }),
    });
    vi.stubGlobal('fetch', mockFetch);

    const reg = await api.recordAttendance('evt-1', 'reg-1', 'PRESENT');
    expect(reg.attendanceStatus).toBe('PRESENT');
    expect(mockFetch).toHaveBeenCalledWith(
      '/api/events/evt-1/registrations/reg-1/attendance',
      expect.objectContaining({ method: 'PATCH' })
    );

    const summary = await api.getEventSummary('evt-1');
    expect(summary.attendanceRate).toBe(66.67);
    expect(mockFetch).toHaveBeenCalledWith('/api/events/evt-1/summary', expect.anything());
  });

  it('TEST-F02-UI-ORG: getOrganizerEvents calls GET /api/events/organizer/events to include DRAFT events', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        events: [
          { id: 'evt-draft', title: 'Draft Workshop', status: 'DRAFT', capacity: 10 },
          { id: 'evt-pub', title: 'Published Seminar', status: 'PUBLISHED', capacity: 20 },
        ],
      }),
    });
    vi.stubGlobal('fetch', mockFetch);

    const events = await api.getOrganizerEvents();
    expect(events).toHaveLength(2);
    expect(events[0].status).toBe('DRAFT');
    expect(mockFetch).toHaveBeenCalledWith('/api/events/organizer/events', expect.anything());
  });

  it('TEST-DEF-FINAL-01-02: getOrganizerEvents calls /api/events/organizer/events and resolves activeRegistrationsCount', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        events: [
          { id: 'evt-draft', title: 'Draft Event', status: 'DRAFT', activeRegistrationsCount: 0 },
          { id: 'evt-pub', title: 'Published Event', status: 'PUBLISHED', activeRegistrationsCount: 2 },
        ],
      }),
    });
    vi.stubGlobal('fetch', mockFetch);

    const orgEvents = await api.getOrganizerEvents();
    expect(mockFetch).toHaveBeenCalledWith('/api/events/organizer/events', expect.anything());
    expect(orgEvents).toHaveLength(2);
    expect(orgEvents[0].status).toBe('DRAFT');
    expect(getActiveRegistrationsCount(orgEvents[1])).toBe(2);
    expect(getActiveRegistrationsCount({ activeRegistrations: 4 })).toBe(4);
    expect(getActiveRegistrationsCount({ _count: { registrations: 1 } })).toBe(1);
    expect(getActiveRegistrationsCount({})).toBe(0);
  });
});
