import { User, EventItem, RegistrationItem, RosterResponse, AttendanceStatus, EventSummary } from './types';

const API_BASE = '/api';

async function fetchJSON<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${url}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
    credentials: 'include',
  });

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const errorMsg = data.error || data.message || `Request failed with status ${res.status}`;
    throw new Error(errorMsg);
  }

  return data as T;
}

export function getActiveRegistrationsCount(
  evt: Pick<EventItem, 'activeRegistrationsCount' | 'activeRegistrations' | '_count'>
): number {
  return evt.activeRegistrationsCount ?? evt.activeRegistrations ?? evt._count?.registrations ?? 0;
}

export const api = {
  // Auth (F-01)
  async login(email: string, password: string): Promise<{ user: User }> {
    return fetchJSON<{ user: User }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },

  async getMe(): Promise<{ user: User }> {
    return fetchJSON<{ user: User }>('/auth/me');
  },

  async logout(): Promise<{ message: string }> {
    return fetchJSON<{ message: string }>('/auth/logout', {
      method: 'POST',
    });
  },

  // Events (F-02, F-07)
  async getEvents(filters?: {
    category?: string;
    q?: string;
    availableOnly?: boolean;
  }): Promise<EventItem[]> {
    const params = new URLSearchParams();
    if (filters?.category) params.set('category', filters.category);
    if (filters?.q) params.set('q', filters.q);
    if (filters?.availableOnly) params.set('availableOnly', 'true');
    const qs = params.toString();
    const res = await fetchJSON<{ events: EventItem[] } | EventItem[]>(
      qs ? `/events?${qs}` : '/events'
    );
    return Array.isArray(res) ? res : res.events || [];
  },

  async getOrganizerEvents(): Promise<EventItem[]> {
    const res = await fetchJSON<{ events: EventItem[] } | EventItem[]>('/events/organizer/events');
    return Array.isArray(res) ? res : res.events || [];
  },

  async createEvent(eventData: {
    title: string;
    description: string;
    location: string;
    startAt: string;
    endAt: string;
    capacity: number;
    category?: string;
    registrationDeadline?: string | null;
  }): Promise<EventItem> {
    const payload = {
      ...eventData,
      category: eventData.category || 'WORKSHOP',
    };
    const res = await fetchJSON<{ event: EventItem } | EventItem>('/events', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return 'event' in res ? res.event : res;
  },

  async publishEvent(eventId: string): Promise<EventItem> {
    const res = await fetchJSON<{ event: EventItem } | EventItem>(`/events/${eventId}/publish`, {
      method: 'POST',
    });
    return 'event' in res ? res.event : res;
  },

  async updateCapacity(eventId: string, capacity: number): Promise<EventItem> {
    const res = await fetchJSON<{ event: EventItem } | EventItem>(`/events/${eventId}/capacity`, {
      method: 'PATCH',
      body: JSON.stringify({ capacity }),
    });
    return 'event' in res ? res.event : res;
  },

  async updateEvent(
    eventId: string,
    eventData: Partial<{
      title: string;
      description: string;
      category: string;
      location: string;
      startAt: string;
      endAt: string;
      capacity: number;
      registrationDeadline: string | null;
    }>
  ): Promise<EventItem> {
    const res = await fetchJSON<{ event: EventItem } | EventItem>(`/events/${eventId}`, {
      method: 'PATCH',
      body: JSON.stringify(eventData),
    });
    return 'event' in res ? res.event : res;
  },

  async closeEvent(eventId: string): Promise<EventItem> {
    const res = await fetchJSON<{ event: EventItem } | EventItem>(`/events/${eventId}/close`, {
      method: 'POST',
    });
    return 'event' in res ? res.event : res;
  },

  async cancelEvent(eventId: string): Promise<EventItem> {
    return this.closeEvent(eventId);
  },

  // Roster (F-04, F-08)
  async getEventRoster(eventId: string): Promise<RosterResponse> {
    // Aligns with Contract F-04 & F-08: GET /api/events/:id/registrations
    const data = await fetchJSON<{
      event: { id: string; title: string; status?: EventItem['status']; capacity: number; activeRegistrationsCount: number };
      registrations: Array<{
        id: string;
        status: string;
        attendanceStatus?: AttendanceStatus;
        checkedInAt?: string | null;
        checkedInBy?: string | null;
        createdAt: string;
        participant: { id: string; name: string; email: string };
      }>;
    }>(`/events/${eventId}/registrations`);

    const capacity = data.event?.capacity || 0;
    const totalConfirmed = data.registrations?.length || 0;
    const remainingSeats = Math.max(0, capacity - totalConfirmed);

    return {
      eventId,
      title: data.event?.title || 'Event Roster',
      status: data.event?.status,
      capacity,
      totalConfirmed,
      remainingSeats,
      attendees: (data.registrations || []).map((r) => ({
        id: r.id,
        userId: r.participant.id,
        status: (r.status as any) || 'CONFIRMED',
        attendanceStatus: r.attendanceStatus || 'UNMARKED',
        checkedInAt: r.checkedInAt || null,
        checkedInBy: r.checkedInBy || null,
        createdAt: r.createdAt,
        user: r.participant,
      })),
    };
  },

  async recordAttendance(
    eventId: string,
    registrationId: string,
    attendanceStatus: 'PRESENT' | 'ABSENT'
  ): Promise<{ id: string; attendanceStatus: AttendanceStatus; checkedInAt: string; checkedInBy: string }> {
    const res = await fetchJSON<{
      registration: { id: string; attendanceStatus: AttendanceStatus; checkedInAt: string; checkedInBy: string };
    }>(`/events/${eventId}/registrations/${registrationId}/attendance`, {
      method: 'PATCH',
      body: JSON.stringify({ attendanceStatus }),
    });
    return res.registration;
  },

  async getEventSummary(eventId: string): Promise<EventSummary> {
    const res = await fetchJSON<{ summary: EventSummary }>(`/events/${eventId}/summary`);
    return res.summary;
  },

  // Registrations (F-03)
  async registerForEvent(eventId: string): Promise<RegistrationItem> {
    // Aligns with Contract F-03: POST /api/events/:id/registrations
    const res = await fetchJSON<{ registration: RegistrationItem } | RegistrationItem>(
      `/events/${eventId}/registrations`,
      { method: 'POST' }
    );
    return 'registration' in res ? res.registration : res;
  },

  async getMyRegistrations(): Promise<RegistrationItem[]> {
    // Aligns with Contract F-03: GET /api/registrations/me
    const res = await fetchJSON<{ registrations: RegistrationItem[] } | RegistrationItem[]>('/registrations/me');
    return Array.isArray(res) ? res : res.registrations || [];
  },

  async cancelRegistration(registrationId: string): Promise<{ registration: RegistrationItem }> {
    return fetchJSON<{ registration: RegistrationItem }>(`/registrations/${registrationId}/cancel`, {
      method: 'POST',
    });
  },
};
