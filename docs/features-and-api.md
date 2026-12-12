# Features, Data Models, APIs & Testing Audit

## 1. Domain Rules

Defined in `AGENT.md` and reflected across types and test suites:

- **Access Control:** `FULL_ACCESS_NO_AUTH` — every user on localhost has full read/write access to all calendars, events, attendees, and notifications.
- **Time Storage Standards:**
  - **Timed events (`isAllDay: false`):** `startTime` and `endTime` must be ISO 8601 UTC strings (`YYYY-MM-DDTHH:mm:ss.sssZ`).
  - **All-day events (`isAllDay: true`):** `startTime` and `endTime` must be date-only strings (`YYYY-MM-DD`).
- **Cascade Deletion Rules (planned/tested):**
  - Deleting an event cascades to its `attendees` and `notifications`.
  - Deleting a calendar cascades to its `events`, `attendees`, and `notifications`.

---

## 2. Data Models & Seed Data (`backend/src/data/db.json`)

Shared identically between `backend/src/types/models.ts` and `frontend/src/types/models.ts`:

### Entities

1. **`Calendar`**
   - Fields: `id`, `name`, `description`, `color`, `isDefault: boolean`, `isVisible: boolean`.
   - **Seeded (3):**
     - `cal-work` — *Lịch Công việc* (`#3b82f6`, default, visible)
     - `cal-personal` — *Lịch Cá nhân* (`#10b981`, visible)
     - `cal-study` — *Học tập & Dự án* (`#8b5cf6`, visible)

2. **`Event`**
   - Fields: `id`, `calendarId`, `title`, `description`, `startTime`, `endTime`, `isAllDay: boolean`, `location`, `color`, `category`, `recurrence: RecurrenceRule | null`, `reminderMinutes: number[]`, `updatedAt`.
   - `RecurrenceRule`: `{ frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY', endDate?: string, count?: number }`.
   - **Seeded (5):**
     - `evt-1`: *Họp Sprint Planning đầu tuần* (`cal-work`, Meeting, timed, `WEEKLY` x8, reminders `[10, 30]`)
     - `evt-2`: *Review Thiết kế Kiến trúc Fullstack* (`cal-work`, Work, timed, non-recurring, reminders `[15, 60]`)
     - `evt-3`: *Ngày bảo dưỡng sức khỏe & Đọc sách* (`cal-personal`, Personal, all-day `2026-11-06`, reminder `[1440]`)
     - `evt-4`: *Chạy bộ & Tập thể dục buổi chiều* (`cal-personal`, Health, timed, `DAILY` until `2026-11-15`, reminder `[10]`)
     - `evt-5`: *Nộp & Báo cáo tiến độ Đồ án Công nghệ Web* (`cal-study`, Study, timed, non-recurring, reminders `[30, 1440]`)

3. **`EventAttendee`**
   - Fields: `id`, `eventId`, `email`, `status: 'PENDING' | 'ACCEPTED' | 'DECLINED'`.
   - **Seeded (3):** `att-1` (`evt-1`, ACCEPTED), `att-2` (`evt-1`, ACCEPTED), `att-3` (`evt-2`, PENDING).

4. **`Notification`**
   - Fields: `id`, `type: 'REMINDER'`, `message`, `eventId`, `isRead: boolean`, `createdAt`.
   - **Seeded (2):** `notif-1` (`evt-1`, unread), `notif-2` (`evt-5`, unread).

---

## 3. Feature Status Matrix

| Feature Area | Sub-Feature | Status | Current Behavior |
| :--- | :--- | :--- | :--- |
| **System** | Backend Health Check | **Implemented** | `GET /api/health` returns status, accessMode, and UTC timestamp |
| **System** | JSON File Persistence | **Implemented** | `storage.ts` reads/writes `db.json` with test-path isolation & ID generator |
| **Calendar View** | Month / Week / Day Grid Views | **Implemented** | FullCalendar renders seeded events with colors & Vietnamese labels |
| **Calendar View** | Initial Data Loading & Retry | **Implemented** | Fetches calendars & events on mount; shows loading and retryable error banner |
| **Calendar View** | Sidebar Calendar & Event Lists | **Implemented** | Lists all calendars (with default badge) and events (with repeat icon & date) |
| **Calendars** | Create / Edit / Toggle Visibility / Delete | **Skeleton** | UI opens placeholder modal; API returns HTTP `501` |
| **Events** | Create / View Details / Edit / Delete | **Skeleton** | UI opens placeholder modal; API returns HTTP `501` |
| **Events** | Drag-and-Drop Rescheduling | **Skeleton** | FullCalendar `editable` is currently `false` |
| **Events** | Recurring Event Expansion | **Skeleton** | `expandRecurringEvent()` throws not implemented; only base event shown |
| **Search & Filter** | Search by Title / Description / Location | **Skeleton** | Navbar input is read-only; backend ignores query params; `filterEvents()` stubbed |
| **Search & Filter** | Filter by Category & Visible Calendars | **Skeleton** | Navbar category button & sidebar visibility toggle open placeholder modal |
| **Attendees** | List / Invite / Update RSVP Status / Remove | **Skeleton** | Backend routes return `501`; no UI form yet |
| **Notifications** | List / Create / Mark Read / Read All / Delete | **Skeleton** | Bell icon opens placeholder modal; backend routes return `501` |
| **Reminders** | Client-side Due Reminder Detection | **Skeleton** | `getDueReminders()` stubbed; no `setInterval` polling loop yet |

---

## 4. Backend REST API Reference

Base URL: `http://localhost:4000/api` (20 total routes defined).

### Health (`backend/src/app.ts`)

| Method | Endpoint | Status | Notes |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | **Implemented** | Returns `{ status: 'ok', accessMode: 'FULL_ACCESS_NO_AUTH', timestamp }` |

### Calendars (`backend/src/routes/calendars.ts` & `services/calendarService.ts`)

| Method | Endpoint | Status | Planned / Current Behavior |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/calendars` | **Implemented** | Returns all calendars from `db.json` |
| `GET` | `/api/calendars/:id` | **Stub (501)** | Fetch single calendar (`200` / `404`) |
| `POST` | `/api/calendars` | **Stub (501)** | Create calendar (`201`), update other `isDefault` flags if needed |
| `PUT` | `/api/calendars/:id` | **Stub (501)** | Update calendar properties/visibility (`200` / `404`) |
| `DELETE` | `/api/calendars/:id` | **Stub (501)** | Delete calendar + cascade events/attendees/notifications (`204` / `404`) |

### Events (`backend/src/routes/events.ts` & `services/eventService.ts`)

| Method | Endpoint | Status | Planned / Current Behavior |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/events` | **Partial** | Returns all events; query filters (`calendarId`, `category`, `search`) not yet applied |
| `GET` | `/api/events/:id` | **Stub (501)** | Fetch single event (`200` / `404`) |
| `POST` | `/api/events` | **Stub (501)** | Validate & normalize time (`normalizeEventTime`, `validateTimeRange`), save (`201` / `400`) |
| `PUT` | `/api/events/:id` | **Stub (501)** | Update fields, re-normalize time & `updatedAt` (`200` / `404`) |
| `DELETE` | `/api/events/:id` | **Stub (501)** | Delete event + cascade attendees & notifications (`204` / `404`) |

### Attendees (`backend/src/routes/attendees.ts` & `services/attendeeService.ts`)

| Method | Endpoint | Status | Planned Behavior |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/attendees` | **Stub (501)** | List attendees (optional `?eventId=` filter) |
| `POST` | `/api/attendees` | **Stub (501)** | Add attendee with default `'PENDING'` status (`201`) |
| `PATCH` | `/api/attendees/:id` | **Stub (501)** | Update RSVP status (`PENDING` / `ACCEPTED` / `DECLINED`) |
| `DELETE` | `/api/attendees/:id` | **Stub (501)** | Remove attendee (`204` / `404`) |

### Notifications (`backend/src/routes/notifications.ts` & `services/notificationService.ts`)

| Method | Endpoint | Status | Planned Behavior |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/notifications` | **Stub (501)** | List notifications sorted newest-first by `createdAt` |
| `POST` | `/api/notifications` | **Stub (501)** | Create `REMINDER` notification (`isRead: false`, `201`) |
| `PATCH` | `/api/notifications/read-all` | **Stub (501)** | Mark all notifications as read |
| `PATCH` | `/api/notifications/:id/read` | **Stub (501)** | Mark one notification as read/unread |
| `DELETE` | `/api/notifications/:id` | **Stub (501)** | Delete notification (`204` / `404`) |

---

## 5. Frontend API Client & Utility Functions

### API Client (`frontend/src/api/calendarApi.ts`)

- **Implemented:** `requestJson<T>()`, `getCalendars()`, `getEvents()`.
- **Stubbed (throw `'Chưa cài đặt chức năng'`):** `createCalendar`, `updateCalendar`, `deleteCalendar`, `createEvent`, `updateEvent`, `deleteEvent`, `getAttendees`, `addAttendee`, `updateAttendeeStatus`, `deleteAttendee`, `getNotifications`, `createNotification`, `markNotificationRead`, `markAllNotificationsRead`, `deleteNotification`.

### Date & Calendar Utilities (`frontend/src/utils/dateUtils.ts`)

All 8 exported helper functions are currently defined with strict TypeScript signatures and throw `'Chưa cài đặt chức năng'`:

1. `formatDateOnly(input: Date | string): string`
2. `formatToIsoUtc(input: Date | string): string`
3. `toFormInputValue(value: string, isAllDay: boolean): string`
4. `fromFormInputValue(value: string, isAllDay: boolean): string`
5. `calculateEventDurationMinutes(startTime, endTime, isAllDay): number`
6. `expandRecurringEvent(event: Event, maxOccurrences = 52): CalendarDisplayEvent[]`
7. `filterEvents(events: Event[], options: EventFilterOptions): Event[]`
8. `getDueReminders(events: Event[], now: Date, toleranceMinutes = 1): DueReminderItem[]`

---

## 6. Test Suite Inventory

Both test suites are pre-written as specifications for the complete application (25 total test cases):

### Backend API Tests (`backend/tests/events.api.test.ts` — 14 tests)

Uses **Vitest + Supertest** with `beforeEach`/`afterEach` copying `db.json` to `db.test.tmp.json` so seed data is never mutated.

- `GET /api/events` (2 tests): list all seeded events; filter by `calendarId` & `search`.
- `GET /api/events/:id` (2 tests): fetch existing event; return `404` when missing.
- `POST /api/events` (3 tests): create timed ISO event; create all-day `YYYY-MM-DD` event; return `400` on blank title or `endTime < startTime`.
- `PUT /api/events/:id` (2 tests): update existing event; return `404` when missing.
- `DELETE /api/events/:id` (2 tests): delete event with cascade to attendees/notifications; return `404` when missing.
- `Calendars, Attendees & Notifications CRUD` (3 tests): create & toggle calendar visibility; add & update attendee status; list & mark all notifications read.

### Frontend Unit Tests (`frontend/tests/dateUtils.test.ts` — 11 tests)

Uses **Vitest** (`environment: 'node'`).

- `formatDateOnly` & `formatToIsoUtc` (2 tests)
- `calculateEventDurationMinutes` (2 tests: timed 90-min event & 2-day all-day event = 2880 mins)
- `expandRecurringEvent` (3 tests: non-recurring, `WEEKLY` with `count: 4`, `DAILY` with `endDate`)
- `filterEvents` (3 tests: by `visibleCalendarIds`, `searchQuery`, and `category`)
- `getDueReminders` (1 test: matches `reminderMinutes` window before `startTime`)
