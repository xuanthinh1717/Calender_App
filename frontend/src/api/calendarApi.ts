import {
  AttendeeStatus,
  Calendar,
  CreateAttendeePayload,
  CreateCalendarPayload,
  CreateEventPayload,
  Event,
  EventAttendee,
  Notification,
  UpdateCalendarPayload,
  UpdateEventPayload
} from '../types/models';

const API_BASE_URL = 'http://localhost:4000/api';

export interface EventFilterParams {
  calendarId?: string;
  category?: string;
  search?: string;
}

async function requestJson<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers ?? {})
    },
    ...options
  });

  if (!response.ok) {
    const errorBody = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(errorBody.error ?? `HTTP Error ${response.status}`);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export const calendarApi = {
  getCalendars: (): Promise<Calendar[]> => requestJson<Calendar[]>('/calendars'),

  getEvents: (filters?: EventFilterParams): Promise<Event[]> => {
    const params = new URLSearchParams();
    if (filters?.calendarId) params.set('calendarId', filters.calendarId);
    if (filters?.category) params.set('category', filters.category);
    if (filters?.search) params.set('search', filters.search);
    const query = params.toString();
    return requestJson<Event[]>(query ? `/events?${query}` : '/events');
  },

  createCalendar: (payload: CreateCalendarPayload): Promise<Calendar> =>
    requestJson<Calendar>('/calendars', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  updateCalendar: (id: string, payload: UpdateCalendarPayload): Promise<Calendar> =>
    requestJson<Calendar>(`/calendars/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),

  deleteCalendar: (id: string): Promise<void> =>
    requestJson<void>(`/calendars/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),

  createEvent: (payload: CreateEventPayload): Promise<Event> =>
    requestJson<Event>('/events', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  updateEvent: (id: string, payload: UpdateEventPayload): Promise<Event> =>
    requestJson<Event>(`/events/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),

  deleteEvent: (id: string): Promise<void> =>
    requestJson<void>(`/events/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),

  getAttendees: (eventId?: string): Promise<EventAttendee[]> => {
    const query = eventId ? `?eventId=${encodeURIComponent(eventId)}` : '';
    return requestJson<EventAttendee[]>(`/attendees${query}`);
  },

  addAttendee: (payload: CreateAttendeePayload): Promise<EventAttendee> =>
    requestJson<EventAttendee>('/attendees', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  updateAttendeeStatus: (id: string, status: AttendeeStatus): Promise<EventAttendee> =>
    requestJson<EventAttendee>(`/attendees/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    }),

  deleteAttendee: (id: string): Promise<void> =>
    requestJson<void>(`/attendees/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),

  getNotifications: (): Promise<Notification[]> =>
    requestJson<Notification[]>('/notifications'),

  createNotification: (payload: {
    message: string;
    eventId: string;
  }): Promise<Notification> =>
    requestJson<Notification>('/notifications', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  markNotificationRead: (id: string, isRead = true): Promise<Notification> =>
    requestJson<Notification>(`/notifications/${encodeURIComponent(id)}/read`, {
      method: 'PATCH',
      body: JSON.stringify({ isRead })
    }),

  markAllNotificationsRead: (): Promise<Notification[]> =>
    requestJson<Notification[]>('/notifications/read-all', {
      method: 'PATCH'
    }),

  deleteNotification: (id: string): Promise<void> =>
    requestJson<void>(`/notifications/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    })
};
