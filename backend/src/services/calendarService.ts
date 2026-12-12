import { generateId, readDb, writeDb } from '../data/storage';
import { ServiceError } from '../types/errors';
import { Calendar, CreateCalendarInput, UpdateCalendarInput } from '../types/models';

export function getAllCalendars(): Calendar[] {
  const db = readDb();
  return db.calendars;
}

export function getCalendarById(id: string): Calendar | undefined {
  const db = readDb();
  return db.calendars.find((calendar) => calendar.id === id);
}

export function createCalendar(input: CreateCalendarInput): Calendar {
  if (typeof input.name !== 'string' || input.name.trim() === '') {
    throw new ServiceError('Tên lịch không được để trống', 400);
  }

  const db = readDb();
  const isDefault = Boolean(input.isDefault);

  if (isDefault) {
    db.calendars = db.calendars.map((calendar) => ({
      ...calendar,
      isDefault: false
    }));
  }

  const newCalendar: Calendar = {
    id: generateId('cal'),
    name: input.name.trim(),
    description: typeof input.description === 'string' ? input.description.trim() : '',
    color:
      typeof input.color === 'string' && input.color.trim() !== ''
        ? input.color.trim()
        : '#3b82f6',
    isDefault,
    isVisible: input.isVisible !== undefined ? Boolean(input.isVisible) : true
  };

  db.calendars.push(newCalendar);
  writeDb(db);

  return newCalendar;
}

export function updateCalendar(id: string, input: UpdateCalendarInput): Calendar | null {
  const db = readDb();
  const index = db.calendars.findIndex((calendar) => calendar.id === id);

  if (index === -1) {
    return null;
  }

  const existing = db.calendars[index];

  let name = existing.name;
  if (input.name !== undefined) {
    if (typeof input.name !== 'string' || input.name.trim() === '') {
      throw new ServiceError('Tên lịch không được để trống', 400);
    }
    name = input.name.trim();
  }

  const nextIsDefault =
    input.isDefault !== undefined ? Boolean(input.isDefault) : existing.isDefault;

  if (input.isDefault === true) {
    db.calendars = db.calendars.map((calendar) =>
      calendar.id === id ? calendar : { ...calendar, isDefault: false }
    );
  }

  const updatedCalendar: Calendar = {
    ...existing,
    name,
    description:
      input.description !== undefined ? input.description.trim() : existing.description,
    color:
      input.color !== undefined && input.color.trim() !== ''
        ? input.color.trim()
        : existing.color,
    isDefault: nextIsDefault,
    isVisible: input.isVisible !== undefined ? Boolean(input.isVisible) : existing.isVisible
  };

  db.calendars[index] = updatedCalendar;
  writeDb(db);

  return updatedCalendar;
}

export function deleteCalendar(id: string): boolean {
  const db = readDb();
  const target = db.calendars.find((calendar) => calendar.id === id);

  if (!target) {
    return false;
  }

  if (target.isDefault) {
    throw new ServiceError('Không thể xóa lịch mặc định', 400);
  }

  const deletedEventIds = new Set(
    db.events.filter((event) => event.calendarId === id).map((event) => event.id)
  );

  db.calendars = db.calendars.filter((calendar) => calendar.id !== id);
  db.events = db.events.filter((event) => event.calendarId !== id);
  db.attendees = db.attendees.filter((attendee) => !deletedEventIds.has(attendee.eventId));
  db.notifications = db.notifications.filter(
    (notification) => !deletedEventIds.has(notification.eventId)
  );

  writeDb(db);
  return true;
}
