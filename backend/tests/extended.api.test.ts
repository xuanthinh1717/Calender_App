import fs from 'fs';
import path from 'path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import app from '../src/app';
import { resetDbFilePath, setDbFilePath } from '../src/data/storage';
import { Calendar, Event, EventAttendee, Notification } from '../src/types/models';

const ORIGINAL_DB_PATH = path.join(__dirname, '../src/data/db.json');
const TEMP_DB_PATH = path.join(__dirname, '../src/data/db.extended.test.tmp.json');

describe('Extended Backend API Tests (Validation, Cascade, Edge Cases)', () => {
  beforeEach(() => {
    fs.copyFileSync(ORIGINAL_DB_PATH, TEMP_DB_PATH);
    setDbFilePath(TEMP_DB_PATH);
  });

  afterEach(() => {
    resetDbFilePath();
    if (fs.existsSync(TEMP_DB_PATH)) {
      fs.unlinkSync(TEMP_DB_PATH);
    }
  });

  describe('GET /api/events?category=...', () => {
    it('filters events by category case-insensitively', async () => {
      const lowerRes = await request(app).get('/api/events?category=meeting');
      expect(lowerRes.status).toBe(200);
      const meetings = lowerRes.body as Event[];
      expect(meetings.length).toBeGreaterThan(0);
      expect(meetings.every((e) => e.category.toLowerCase() === 'meeting')).toBe(true);

      const upperRes = await request(app).get('/api/events?category=STUDY');
      expect(upperRes.status).toBe(200);
      const studies = upperRes.body as Event[];
      expect(studies.length).toBe(1);
      expect(studies[0].id).toBe('evt-5');
    });
  });

  describe('Events foreign-key & partial-update validation', () => {
    it('returns 400 when POST /api/events uses a non-existent calendarId', async () => {
      const res = await request(app).post('/api/events').send({
        calendarId: 'cal-does-not-exist',
        title: 'Invalid Calendar Event',
        startTime: '2026-11-10T09:00:00.000Z',
        endTime: '2026-11-10T10:00:00.000Z',
        isAllDay: false
      });
      expect(res.status).toBe(400);
    });

    it('returns 400 when PUT /api/events/:id uses a non-existent calendarId or invalid merged time range', async () => {
      const badCalRes = await request(app).put('/api/events/evt-1').send({
        calendarId: 'cal-unknown'
      });
      expect(badCalRes.status).toBe(400);

      const emptyTitleRes = await request(app).put('/api/events/evt-1').send({
        title: '   '
      });
      expect(emptyTitleRes.status).toBe(400);

      // evt-1 starts at 2026-11-04T02:00:00.000Z; setting only endTime earlier must fail
      const badTimeRes = await request(app).put('/api/events/evt-1').send({
        endTime: '2026-11-04T01:00:00.000Z'
      });
      expect(badTimeRes.status).toBe(400);
    });
  });

  describe('Calendars CRUD, isDefault sync & cascade delete', () => {
    it('returns 200 for GET /api/calendars/:id when found and 404 when missing', async () => {
      const foundRes = await request(app).get('/api/calendars/cal-work');
      expect(foundRes.status).toBe(200);
      expect((foundRes.body as Calendar).name).toBe('Lịch Công việc');

      const missingRes = await request(app).get('/api/calendars/cal-missing');
      expect(missingRes.status).toBe(404);
    });

    it('validates empty name and syncs isDefault across calendars on POST and PUT', async () => {
      const badCreate = await request(app).post('/api/calendars').send({ name: '   ' });
      expect(badCreate.status).toBe(400);

      const createDefaultRes = await request(app).post('/api/calendars').send({
        name: 'Lịch Chính Mới',
        color: '#ef4444',
        isDefault: true
      });
      expect(createDefaultRes.status).toBe(201);
      const created = createDefaultRes.body as Calendar;
      expect(created.isDefault).toBe(true);

      const listAfterCreate = await request(app).get('/api/calendars');
      const calendarsAfterCreate = listAfterCreate.body as Calendar[];
      expect(calendarsAfterCreate.filter((c) => c.isDefault)).toHaveLength(1);
      expect(calendarsAfterCreate.find((c) => c.id === 'cal-work')?.isDefault).toBe(false);

      const badUpdate = await request(app)
        .put(`/api/calendars/${created.id}`)
        .send({ name: '' });
      expect(badUpdate.status).toBe(400);

      const promotePersonal = await request(app)
        .put('/api/calendars/cal-personal')
        .send({ isDefault: true });
      expect(promotePersonal.status).toBe(200);

      const listAfterUpdate = await request(app).get('/api/calendars');
      const calendarsAfterUpdate = listAfterUpdate.body as Calendar[];
      expect(calendarsAfterUpdate.filter((c) => c.isDefault)).toHaveLength(1);
      expect(calendarsAfterUpdate.find((c) => c.id === 'cal-personal')?.isDefault).toBe(true);
      expect(calendarsAfterUpdate.find((c) => c.id === created.id)?.isDefault).toBe(false);
    });

    it('blocks deleting default calendar (400), returns 404 for unknown, and cascades deletes on non-default calendar', async () => {
      const deleteDefaultRes = await request(app).delete('/api/calendars/cal-work');
      expect(deleteDefaultRes.status).toBe(400);

      const deleteMissingRes = await request(app).delete('/api/calendars/cal-does-not-exist');
      expect(deleteMissingRes.status).toBe(404);

      // cal-study has evt-5 and notif-2; add an attendee to evt-5 to verify full cascade
      const attRes = await request(app).post('/api/attendees').send({
        eventId: 'evt-5',
        email: 'student@localhost.local'
      });
      expect(attRes.status).toBe(201);

      const deleteStudyRes = await request(app).delete('/api/calendars/cal-study');
      expect(deleteStudyRes.status).toBe(204);

      const studyEventsRes = await request(app).get('/api/events?calendarId=cal-study');
      expect((studyEventsRes.body as Event[]).length).toBe(0);

      const studyAttendeesRes = await request(app).get('/api/attendees?eventId=evt-5');
      expect((studyAttendeesRes.body as EventAttendee[]).length).toBe(0);

      const notifRes = await request(app).get('/api/notifications');
      const remainingNotifs = notifRes.body as Notification[];
      expect(remainingNotifs.some((n) => n.eventId === 'evt-5')).toBe(false);
    });
  });

  describe('Attendees validation and deletion', () => {
    it('validates email format and eventId existence on POST /api/attendees', async () => {
      const badEmail = await request(app).post('/api/attendees').send({
        eventId: 'evt-1',
        email: 'not-an-email'
      });
      expect(badEmail.status).toBe(400);

      const badEvent = await request(app).post('/api/attendees').send({
        eventId: 'evt-unknown',
        email: 'valid@localhost.local'
      });
      expect(badEvent.status).toBe(400);
    });

    it('validates status on PATCH /api/attendees/:id and supports DELETE (204 & 404)', async () => {
      const badStatus = await request(app)
        .patch('/api/attendees/att-1')
        .send({ status: 'MAYBE' });
      expect(badStatus.status).toBe(400);

      const missingPatch = await request(app)
        .patch('/api/attendees/att-missing')
        .send({ status: 'DECLINED' });
      expect(missingPatch.status).toBe(404);

      const delOk = await request(app).delete('/api/attendees/att-1');
      expect(delOk.status).toBe(204);

      const delAgain = await request(app).delete('/api/attendees/att-1');
      expect(delAgain.status).toBe(404);
    });
  });

  describe('Notifications creation, toggle read/unread, sorting & deletion', () => {
    it('creates notifications with validation and returns newest first', async () => {
      const badEvent = await request(app).post('/api/notifications').send({
        eventId: 'evt-unknown',
        message: 'Reminder test'
      });
      expect(badEvent.status).toBe(400);

      const badMsg = await request(app).post('/api/notifications').send({
        eventId: 'evt-1',
        message: '   '
      });
      expect(badMsg.status).toBe(400);

      const createdRes = await request(app).post('/api/notifications').send({
        eventId: 'evt-2',
        message: 'Nhắc lịch mới nhất'
      });
      expect(createdRes.status).toBe(201);
      const created = createdRes.body as Notification;
      expect(created.type).toBe('REMINDER');
      expect(created.isRead).toBe(false);

      const listRes = await request(app).get('/api/notifications');
      const list = listRes.body as Notification[];
      expect(list[0].id).toBe(created.id);
    });

    it('toggles single notification read/unread, returns 404 when missing, and supports DELETE', async () => {
      const markRead = await request(app)
        .patch('/api/notifications/notif-1/read')
        .send({ isRead: true });
      expect(markRead.status).toBe(200);
      expect((markRead.body as Notification).isRead).toBe(true);

      const markUnread = await request(app)
        .patch('/api/notifications/notif-1/read')
        .send({ isRead: false });
      expect(markUnread.status).toBe(200);
      expect((markUnread.body as Notification).isRead).toBe(false);

      const missingRead = await request(app)
        .patch('/api/notifications/notif-unknown/read')
        .send({ isRead: true });
      expect(missingRead.status).toBe(404);

      const delOk = await request(app).delete('/api/notifications/notif-1');
      expect(delOk.status).toBe(204);

      const delMissing = await request(app).delete('/api/notifications/notif-1');
      expect(delMissing.status).toBe(404);
    });
  });
});
