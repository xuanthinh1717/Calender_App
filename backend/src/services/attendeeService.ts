import { generateId, readDb, writeDb } from '../data/storage';
import { ServiceError } from '../types/errors';
import { AttendeeStatus, CreateAttendeeInput, EventAttendee } from '../types/models';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_STATUSES: ReadonlySet<AttendeeStatus> = new Set([
  'PENDING',
  'ACCEPTED',
  'DECLINED'
]);

export function getAttendees(eventId?: string): EventAttendee[] {
  const db = readDb();
  if (eventId && eventId.trim() !== '') {
    const trimmed = eventId.trim();
    return db.attendees.filter((attendee) => attendee.eventId === trimmed);
  }
  return db.attendees;
}

export function createAttendee(input: CreateAttendeeInput): EventAttendee {
  if (typeof input.eventId !== 'string' || input.eventId.trim() === '') {
    throw new ServiceError('eventId không được để trống', 400);
  }

  if (typeof input.email !== 'string' || input.email.trim() === '') {
    throw new ServiceError('Email người tham dự không được để trống', 400);
  }

  const email = input.email.trim().toLowerCase();
  if (!EMAIL_REGEX.test(email)) {
    throw new ServiceError('Định dạng email không hợp lệ', 400);
  }

  const status: AttendeeStatus = input.status ?? 'PENDING';
  if (!VALID_STATUSES.has(status)) {
    throw new ServiceError('Trạng thái người tham dự không hợp lệ', 400);
  }

  const db = readDb();
  const eventId = input.eventId.trim();
  const eventExists = db.events.some((event) => event.id === eventId);

  if (!eventExists) {
    throw new ServiceError(`Sự kiện với id "${eventId}" không tồn tại`, 400);
  }

  const newAttendee: EventAttendee = {
    id: generateId('att'),
    eventId,
    email,
    status
  };

  db.attendees.push(newAttendee);
  writeDb(db);

  return newAttendee;
}

export function updateAttendeeStatus(
  id: string,
  status: AttendeeStatus
): EventAttendee | null {
  if (!VALID_STATUSES.has(status)) {
    throw new ServiceError('Trạng thái phản hồi phải là PENDING, ACCEPTED hoặc DECLINED', 400);
  }

  const db = readDb();
  const index = db.attendees.findIndex((attendee) => attendee.id === id);

  if (index === -1) {
    return null;
  }

  const updated: EventAttendee = {
    ...db.attendees[index],
    status
  };

  db.attendees[index] = updated;
  writeDb(db);

  return updated;
}

export function deleteAttendee(id: string): boolean {
  const db = readDb();
  const exists = db.attendees.some((attendee) => attendee.id === id);

  if (!exists) {
    return false;
  }

  db.attendees = db.attendees.filter((attendee) => attendee.id !== id);
  writeDb(db);
  return true;
}
