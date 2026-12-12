import { generateId, readDb, writeDb } from '../data/storage';
import { ServiceError } from '../types/errors';
import { CreateNotificationInput, Notification } from '../types/models';

function sortNotificationsNewestFirst(notifications: Notification[]): Notification[] {
  return [...notifications].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export function getAllNotifications(): Notification[] {
  const db = readDb();
  return sortNotificationsNewestFirst(db.notifications);
}

export function createNotification(input: CreateNotificationInput): Notification {
  if (typeof input.message !== 'string' || input.message.trim() === '') {
    throw new ServiceError('Nội dung thông báo không được để trống', 400);
  }

  if (typeof input.eventId !== 'string' || input.eventId.trim() === '') {
    throw new ServiceError('eventId không được để trống', 400);
  }

  const db = readDb();
  const eventId = input.eventId.trim();
  const eventExists = db.events.some((event) => event.id === eventId);

  if (!eventExists) {
    throw new ServiceError(`Sự kiện với id "${eventId}" không tồn tại`, 400);
  }

  const newNotification: Notification = {
    id: generateId('notif'),
    type: input.type ?? 'REMINDER',
    message: input.message.trim(),
    eventId,
    isRead: input.isRead !== undefined ? Boolean(input.isRead) : false,
    createdAt: new Date().toISOString()
  };

  db.notifications.push(newNotification);
  writeDb(db);

  return newNotification;
}

export function markNotificationRead(id: string, isRead = true): Notification | null {
  const db = readDb();
  const index = db.notifications.findIndex((notification) => notification.id === id);

  if (index === -1) {
    return null;
  }

  const updated: Notification = {
    ...db.notifications[index],
    isRead
  };

  db.notifications[index] = updated;
  writeDb(db);

  return updated;
}

export function markAllNotificationsRead(): Notification[] {
  const db = readDb();
  db.notifications = db.notifications.map((notification) => ({
    ...notification,
    isRead: true
  }));
  writeDb(db);

  return sortNotificationsNewestFirst(db.notifications);
}

export function deleteNotification(id: string): boolean {
  const db = readDb();
  const exists = db.notifications.some((notification) => notification.id === id);

  if (!exists) {
    return false;
  }

  db.notifications = db.notifications.filter((notification) => notification.id !== id);
  writeDb(db);
  return true;
}
