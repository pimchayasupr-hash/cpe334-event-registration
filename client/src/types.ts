export type Role = 'ORGANIZER' | 'PARTICIPANT';

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export type EventStatus = 'DRAFT' | 'PUBLISHED' | 'CLOSED' | 'CANCELLED';

export interface ScheduleConflict {
  eventId: string;
  title: string;
  startAt: string;
  endAt: string;
}

export interface EventItem {
  id: string;
  title: string;
  description: string;
  location: string;
  startAt: string;
  endAt: string;
  registrationDeadline?: string | null;
  capacity: number;
  status: EventStatus;
  organizerId: string;
  organizer?: {
    id: string;
    name: string;
    email: string;
  };
  activeRegistrations?: number;
  activeRegistrationsCount?: number;
  remainingSeats?: number;
  scheduleConflict?: ScheduleConflict | null;
  _count?: {
    registrations: number;
  };
}

export type RegistrationStatus = 'ACTIVE' | 'CONFIRMED' | 'CANCELLED';
export type AttendanceStatus = 'UNMARKED' | 'PRESENT' | 'ABSENT';

export interface RegistrationItem {
  id: string;
  eventId: string;
  userId: string;
  status: RegistrationStatus;
  createdAt: string;
  cancelledAt?: string | null;
  event: EventItem;
}

export interface RosterAttendee {
  id: string;
  userId: string;
  status: RegistrationStatus;
  attendanceStatus?: AttendanceStatus;
  checkedInAt?: string | null;
  checkedInBy?: string | null;
  createdAt: string;
  user: {
    id: string;
    name: string;
    email: string;
  };
}

export interface EventSummary {
  eventId: string;
  title: string;
  status: EventStatus;
  capacity: number;
  remainingSeats: number;
  activeRegistrationsCount: number;
  cancelledRegistrationsCount: number;
  presentCount: number;
  absentCount: number;
  unmarkedCount: number;
  attendanceRate: number;
}

export interface RosterResponse {
  eventId: string;
  title: string;
  status?: EventStatus;
  capacity: number;
  totalConfirmed: number;
  remainingSeats: number;
  attendees: RosterAttendee[];
}
