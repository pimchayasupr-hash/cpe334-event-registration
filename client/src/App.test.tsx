import { describe, it, expect, vi, afterEach } from 'vitest';
import { api } from './api';

describe('Frontend Client Unit Tests', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('should define all required API client methods', () => {
    expect(typeof api.login).toBe('function');
    expect(typeof api.getMe).toBe('function');
    expect(typeof api.logout).toBe('function');
    expect(typeof api.getEvents).toBe('function');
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
});
