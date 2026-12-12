export type RecurrenceFrequency = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';

export interface RecurrenceRule {
  frequency: RecurrenceFrequency;
  endDate?: string;
  count?: number;
}

export interface Calendar {
  id: string;
  name: string;
  description: string;
  color: string;
  isDefault: boolean;
  isVisible: boolean;
}

export interface Event {
  id: string;
  calendarId: string;
  title: string;
  description: string;
  startTime: string;
  endTime: string;
  isAllDay: boolean;
  location: string;
  color: string;
  category: string;
  recurrence: RecurrenceRule | null;
  reminderMinutes: number[];
  updatedAt: string;
}

export type AttendeeStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED';

export interface EventAttendee {
  id: string;
  eventId: string;
  email: string;
  status: AttendeeStatus;
}

export type NotificationType = 'REMINDER';

export interface Notification {
  id: string;
  type: NotificationType;
  message: string;
  eventId: string;
  isRead: boolean;
  createdAt: string;
}

export interface DatabaseSchema {
  calendars: Calendar[];
  events: Event[];
  attendees: EventAttendee[];
  notifications: Notification[];
  sentInAppReminders?: string[];
  sentDiscordReminders?: string[];
}

export interface CreateCalendarInput {
  name: string;
  description?: string;
  color?: string;
  isDefault?: boolean;
  isVisible?: boolean;
}

export interface UpdateCalendarInput {
  name?: string;
  description?: string;
  color?: string;
  isDefault?: boolean;
  isVisible?: boolean;
}

export interface CreateEventInput {
  calendarId: string;
  title: string;
  description?: string;
  startTime: string;
  endTime: string;
  isAllDay?: boolean;
  location?: string;
  color?: string;
  category?: string;
  recurrence?: RecurrenceRule | null;
  reminderMinutes?: number[];
}

export type UpdateEventInput = Partial<CreateEventInput>;

export interface CreateAttendeeInput {
  eventId: string;
  email: string;
  status?: AttendeeStatus;
}

export interface CreateNotificationInput {
  type?: NotificationType;
  message: string;
  eventId: string;
  isRead?: boolean;
}
