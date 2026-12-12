import { generateId, readDb, writeDb } from '../data/storage';
import { ServiceError } from '../types/errors';
import {
  CreateEventInput,
  Event,
  RecurrenceFrequency,
  RecurrenceRule,
  UpdateEventInput
} from '../types/models';

export interface EventFilterParams {
  calendarId?: string;
  category?: string;
  search?: string;
}

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_PREFIX_REGEX = /^(\d{4})-(\d{2})-(\d{2})/;
const VALID_FREQUENCIES: ReadonlySet<RecurrenceFrequency> = new Set([
  'DAILY',
  'WEEKLY',
  'MONTHLY',
  'YEARLY'
]);

function assertValidCalendarDateParts(year: number, month: number, day: number): void {
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  if (
    utcDate.getUTCFullYear() !== year ||
    utcDate.getUTCMonth() !== month - 1 ||
    utcDate.getUTCDate() !== day
  ) {
    throw new ServiceError('Ngày không tồn tại trong lịch', 400);
  }
}

export function normalizeEventTime(value: string, isAllDay: boolean): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ServiceError('Thời gian sự kiện không được để trống', 400);
  }

  const trimmed = value.trim();

  if (isAllDay) {
    const exactMatch = DATE_ONLY_REGEX.exec(trimmed);
    if (exactMatch) {
      const year = Number(exactMatch[1]);
      const month = Number(exactMatch[2]);
      const day = Number(exactMatch[3]);
      assertValidCalendarDateParts(year, month, day);
      return trimmed;
    }

    const prefixMatch = DATE_PREFIX_REGEX.exec(trimmed);
    if (prefixMatch) {
      assertValidCalendarDateParts(
        Number(prefixMatch[1]),
        Number(prefixMatch[2]),
        Number(prefixMatch[3])
      );
    }

    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      throw new ServiceError('Định dạng ngày cho sự kiện cả ngày không hợp lệ (YYYY-MM-DD)', 400);
    }

    return parsed.toISOString().slice(0, 10);
  }

  const prefixMatch = DATE_PREFIX_REGEX.exec(trimmed);
  if (prefixMatch) {
    assertValidCalendarDateParts(
      Number(prefixMatch[1]),
      Number(prefixMatch[2]),
      Number(prefixMatch[3])
    );
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new ServiceError('Định dạng thời gian ISO 8601 không hợp lệ', 400);
  }

  return parsed.toISOString();
}

export function validateTimeRange(
  startTime: string,
  endTime: string,
  isAllDay: boolean
): void {
  const normalizedStart = normalizeEventTime(startTime, isAllDay);
  const normalizedEnd = normalizeEventTime(endTime, isAllDay);

  if (isAllDay) {
    if (normalizedEnd < normalizedStart) {
      throw new ServiceError('Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu', 400);
    }
    return;
  }

  if (new Date(normalizedEnd).getTime() < new Date(normalizedStart).getTime()) {
    throw new ServiceError('Thời gian kết thúc phải lớn hơn hoặc bằng thời gian bắt đầu', 400);
  }
}

function normalizeRecurrence(recurrence: RecurrenceRule | null | undefined): RecurrenceRule | null {
  if (recurrence === null || recurrence === undefined) {
    return null;
  }

  if (!VALID_FREQUENCIES.has(recurrence.frequency)) {
    throw new ServiceError('Tần suất lặp lại không hợp lệ', 400);
  }

  const normalized: RecurrenceRule = {
    frequency: recurrence.frequency
  };

  if (recurrence.count !== undefined) {
    if (!Number.isInteger(recurrence.count) || recurrence.count < 1) {
      throw new ServiceError('Số lần lặp lại phải là số nguyên dương', 400);
    }
    normalized.count = recurrence.count;
  }

  if (recurrence.endDate !== undefined && recurrence.endDate.trim() !== '') {
    normalized.endDate = normalizeEventTime(recurrence.endDate, true);
  }

  return normalized;
}

function normalizeReminderMinutes(reminderMinutes: number[] | undefined): number[] {
  if (!Array.isArray(reminderMinutes)) {
    return [];
  }

  const unique = new Set<number>();
  for (const minutes of reminderMinutes) {
    if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes < 0) {
      throw new ServiceError('Giá trị thời gian nhắc lịch không hợp lệ', 400);
    }
    unique.add(Math.round(minutes));
  }

  return Array.from(unique).sort((a, b) => a - b);
}

export function getAllEvents(filters?: EventFilterParams): Event[] {
  const db = readDb();
  let result = db.events;

  if (filters?.calendarId && filters.calendarId.trim() !== '') {
    const calId = filters.calendarId.trim();
    result = result.filter((event) => event.calendarId === calId);
  }

  if (filters?.category && filters.category.trim() !== '') {
    const cat = filters.category.trim().toLowerCase();
    if (cat !== 'all') {
      result = result.filter((event) => event.category.toLowerCase() === cat);
    }
  }

  if (filters?.search && filters.search.trim() !== '') {
    const keyword = filters.search.trim().toLowerCase();
    result = result.filter(
      (event) =>
        event.title.toLowerCase().includes(keyword) ||
        event.description.toLowerCase().includes(keyword) ||
        event.location.toLowerCase().includes(keyword)
    );
  }

  return result;
}

export function getEventById(id: string): Event | undefined {
  const db = readDb();
  return db.events.find((event) => event.id === id);
}

export function createEvent(input: CreateEventInput): Event {
  if (typeof input.title !== 'string' || input.title.trim() === '') {
    throw new ServiceError('Tiêu đề sự kiện không được để trống', 400);
  }

  if (typeof input.calendarId !== 'string' || input.calendarId.trim() === '') {
    throw new ServiceError('calendarId không được để trống', 400);
  }

  if (typeof input.startTime !== 'string' || input.startTime.trim() === '') {
    throw new ServiceError('Thời gian bắt đầu không được để trống', 400);
  }

  if (typeof input.endTime !== 'string' || input.endTime.trim() === '') {
    throw new ServiceError('Thời gian kết thúc không được để trống', 400);
  }

  const db = readDb();
  const calendarId = input.calendarId.trim();
  const targetCalendar = db.calendars.find((cal) => cal.id === calendarId);

  if (!targetCalendar) {
    throw new ServiceError(`Lịch với id "${calendarId}" không tồn tại`, 400);
  }

  const isAllDay = Boolean(input.isAllDay);
  const startTime = normalizeEventTime(input.startTime, isAllDay);
  const endTime = normalizeEventTime(input.endTime, isAllDay);
  validateTimeRange(startTime, endTime, isAllDay);

  const newEvent: Event = {
    id: generateId('evt'),
    calendarId,
    title: input.title.trim(),
    description: typeof input.description === 'string' ? input.description.trim() : '',
    startTime,
    endTime,
    isAllDay,
    location: typeof input.location === 'string' ? input.location.trim() : '',
    color:
      typeof input.color === 'string' && input.color.trim() !== ''
        ? input.color.trim()
        : targetCalendar.color,
    category:
      typeof input.category === 'string' && input.category.trim() !== ''
        ? input.category.trim()
        : 'General',
    recurrence: normalizeRecurrence(input.recurrence),
    reminderMinutes: normalizeReminderMinutes(input.reminderMinutes),
    updatedAt: new Date().toISOString()
  };

  db.events.push(newEvent);
  writeDb(db);

  return newEvent;
}

export function updateEvent(id: string, input: UpdateEventInput): Event | null {
  const db = readDb();
  const index = db.events.findIndex((event) => event.id === id);

  if (index === -1) {
    return null;
  }

  const existing = db.events[index];

  let title = existing.title;
  if (input.title !== undefined) {
    if (typeof input.title !== 'string' || input.title.trim() === '') {
      throw new ServiceError('Tiêu đề sự kiện không được để trống', 400);
    }
    title = input.title.trim();
  }

  let calendarId = existing.calendarId;
  if (input.calendarId !== undefined) {
    if (typeof input.calendarId !== 'string' || input.calendarId.trim() === '') {
      throw new ServiceError('calendarId không được để trống', 400);
    }
    const nextCalendarId = input.calendarId.trim();
    const calendarExists = db.calendars.some((cal) => cal.id === nextCalendarId);
    if (!calendarExists) {
      throw new ServiceError(`Lịch với id "${nextCalendarId}" không tồn tại`, 400);
    }
    calendarId = nextCalendarId;
  }

  const isAllDay = input.isAllDay !== undefined ? Boolean(input.isAllDay) : existing.isAllDay;
  const rawStartTime = input.startTime !== undefined ? input.startTime : existing.startTime;
  const rawEndTime = input.endTime !== undefined ? input.endTime : existing.endTime;

  const startTime = normalizeEventTime(rawStartTime, isAllDay);
  const endTime = normalizeEventTime(rawEndTime, isAllDay);
  validateTimeRange(startTime, endTime, isAllDay);

  const updatedEvent: Event = {
    ...existing,
    calendarId,
    title,
    description:
      input.description !== undefined ? input.description.trim() : existing.description,
    startTime,
    endTime,
    isAllDay,
    location: input.location !== undefined ? input.location.trim() : existing.location,
    color:
      input.color !== undefined && input.color.trim() !== ''
        ? input.color.trim()
        : existing.color,
    category:
      input.category !== undefined && input.category.trim() !== ''
        ? input.category.trim()
        : existing.category,
    recurrence:
      input.recurrence !== undefined
        ? normalizeRecurrence(input.recurrence)
        : existing.recurrence,
    reminderMinutes:
      input.reminderMinutes !== undefined
        ? normalizeReminderMinutes(input.reminderMinutes)
        : existing.reminderMinutes,
    updatedAt: new Date().toISOString()
  };

  db.events[index] = updatedEvent;
  writeDb(db);

  return updatedEvent;
}

export function deleteEvent(id: string): boolean {
  const db = readDb();
  const exists = db.events.some((event) => event.id === id);

  if (!exists) {
    return false;
  }

  db.events = db.events.filter((event) => event.id !== id);
  db.attendees = db.attendees.filter((attendee) => attendee.eventId !== id);
  db.notifications = db.notifications.filter((notification) => notification.eventId !== id);

  writeDb(db);
  return true;
}
