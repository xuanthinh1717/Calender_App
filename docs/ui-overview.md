# UI & Component Overview

## 1. Visual Design System & Styling

- **Locale & Title:** Vietnamese (`<html lang="vi">`), page title `"Lịch & Sự Kiện - Calendar Tracker"`.
- **Styling Engine:** Tailwind CSS v3 (`frontend/tailwind.config.ts`, default theme with no custom extensions).
- **Color Palette:**
  - Page canvas: light cool gray (`bg-slate-50`, text `text-slate-900`).
  - Surface cards & header: crisp white (`bg-white`, `border-slate-200`, `rounded-xl`, `shadow-sm`).
  - Primary brand/accent: blue (`bg-blue-600`, active buttons `#2563eb`, today highlight `#eff6ff`).
  - Error banner: amber (`bg-amber-50`, `border-amber-200`, `text-amber-800`).
  - Calendar/Event color coding: Dynamic hex colors from data (`#3b82f6`, `#2563eb`, `#10b981`, `#059669`, `#8b5cf6`).
- **Custom CSS (`frontend/src/index.css`):** Overrides FullCalendar styles (`.fc`, `.fc-toolbar-title`, `.fc-button-primary`, `.fc-day-today`, `.fc-event`) to match Tailwind slate/blue styling, rounded buttons, pointer cursor, and subtle shadows.
- **Icons:** `lucide-react` (`CalendarDays`, `Search`, `Filter`, `Bell`, `Plus`, `Calendar`, `Eye`, `Trash2`, `Repeat`, `AlertCircle`, `X`).

---

## 2. Routing & Page Layout

### Routing (`frontend/src/App.tsx`)

- `/` -> Renders `<CalendarPage />`.
- `*` -> Redirects to `/` (`<Navigate to="/" replace />`).

### Responsive Layout (`frontend/src/pages/CalendarPage.tsx`)

```text
+-----------------------------------------------------------------------------+
| Sticky Navbar (max-w-[1600px])                                              |
| [Icon + "Lịch & Sự Kiện"]   [Search Input] [Category Btn] [Bell] [+ Tạo sự kiện] |
+-----------------------------------------------------------------------------+
| Main Container (max-w-[1600px], px-4 sm:px-6, py-6)                         |
| [Optional Error Banner with "Thử lại" button]                               |
|                                                                             |
| +---------------------------+  +------------------------------------------+ |
| | SidebarCalendars (w-80)   |  | CalendarView (flex-1)                    | |
| |                           |  |                                          | |
| | 1. Danh sách Lịch         |  | FullCalendar                             | |
| |    [+ Thêm lịch]          |  | Toolbar: [< > Hôm nay] [Title]           | |
| |    - Lịch Công việc       |  |          [Tháng | Tuần | Ngày]           | |
| |      [Mặc định] [Eye]     |  |                                          | |
| |    - Lịch Cá nhân [Eye][X]|  | Interactive Calendar Grid                | |
| |    - Học tập & Dự án ...  |  | (contentHeight: 680px)                   | |
| |                           |  |                                          | |
| | 2. Sự kiện (N)            |  |                                          | |
| |    Scrollable list        |  |                                          | |
| |    (max-h-[360px])        |  |                                          | |
| +---------------------------+  +------------------------------------------+ |
+-----------------------------------------------------------------------------+
| Overlay: EventModal (backdrop blur modal, z-50)                             |
+-----------------------------------------------------------------------------+
```

- **Mobile / Tablet (`< lg`):** Sidebar stacks vertically above the main calendar (`flex-col`).
- **Desktop (`lg:`):** Two-column layout (`lg:flex-row`) with a fixed `lg:w-80` left sidebar and `flex-1` calendar canvas.
- **Loading State:** Centered white card displaying `"Đang tải dữ liệu lịch và sự kiện..."` while fetching initial calendars and events.
- **Error State:** Top amber alert displaying the error message with a working `"Thử lại"` button that retries `fetchCalendarData()`.

---

## 3. Component-by-Component Breakdown

### 3.1. `CalendarPage` (`frontend/src/pages/CalendarPage.tsx`)

- **Role:** Root page container and state coordinator.
- **State Managed:**
  - `calendars: Calendar[]` & `events: Event[]` — Fetched on mount via `Promise.all([calendarApi.getCalendars(), calendarApi.getEvents()])`.
  - `loading: boolean`, `error: string | null`.
  - `unimplementedModal: { isOpen: boolean; featureName?: string }` — Controls the placeholder dialog when any unimplemented button/action is triggered.
- **Data Transformation:** Maps raw `Event[]` directly to `CalendarDisplayEvent[]` via `useMemo` (without filtering or recurrence expansion yet; `isRecurringInstance` is hardcoded to `false`).

### 3.2. `Navbar` (`frontend/src/components/layout/Navbar.tsx`)

- **Positioning:** Sticky top bar (`sticky top-0 z-30 bg-white/95 backdrop-blur`).
- **UI Elements:**
  1. **Brand Block:** Blue rounded icon badge (`CalendarDays`), title `"Lịch & Sự Kiện"`, subtitle `"Full Access Local Workspace • Không cần đăng nhập"`.
  2. **Search Input:** Read-only input (`placeholder="Tìm sự kiện, địa điểm..."`) with `Search` icon -> *Placeholder: clicking triggers modal (`"Tìm kiếm sự kiện"`).*
  3. **Category Filter Button:** Button labeled `"Tất cả danh mục"` with `Filter` icon -> *Placeholder: clicking triggers modal (`"Lọc theo danh mục"`).*
  4. **Notification Bell:** Renders `<NotificationBell />`.
  5. **Create Event CTA:** Blue primary button `"+ Tạo sự kiện"` -> *Placeholder: clicking triggers modal (`"Tạo sự kiện mới"`).*

### 3.3. `NotificationBell` (`frontend/src/components/layout/NotificationBell.tsx`)

- **UI Elements:** Square outlined icon button with `Bell` icon (`title="Thông báo nhắc lịch"`).
- **Current Status:** No unread badge counter or dropdown panel yet; clicking triggers the placeholder modal (`"Thông báo nhắc lịch"`).

### 3.4. `SidebarCalendars` (`frontend/src/components/calendar/SidebarCalendars.tsx`)

Contains two stacked cards:

1. **Calendars List Card (`"Danh sách Lịch"`):**
   - Header with `CalendarIcon` and `"+ Thêm lịch"` button (*placeholder: `"Thêm lịch mới"`*).
   - Renders every calendar from `GET /api/calendars` showing:
     - Color swatch square with centered white dot matching `cal.color`.
     - Calendar `name` (truncated) and `"Mặc định"` badge if `cal.isDefault === true`.
     - Calendar `description` (truncated).
     - Visibility button (`Eye` icon) -> *placeholder (`"Ẩn/hiện lịch"`).*
     - Delete button (`Trash2` icon, hidden for default calendars, revealed on row hover `group-hover:opacity-100`) -> *placeholder (`"Xóa lịch"`).*
2. **Events List Card (`"Sự kiện ({events.length})"`):**
   - Scrollable list (`max-h-[360px] overflow-y-auto`) with empty state `"Chưa có sự kiện nào."`.
   - Each event item displays:
     - Colored dot (`evt.color`).
     - Event `title` and a blue `Repeat` icon if `evt.recurrence` is non-null.
     - Formatted date/time: `"Cả ngày (YYYY-MM-DD)"` for all-day events, or localized Vietnamese `toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })` for timed events.
     - Optional `location` subtitle.
   - Clicking an event triggers the placeholder modal (`"Xem chi tiết / Chỉnh sửa sự kiện"`).

### 3.5. `CalendarView` (`frontend/src/components/calendar/CalendarView.tsx`)

- **Library:** `@fullcalendar/react` with `dayGridPlugin`, `timeGridPlugin`, and `interactionPlugin`.
- **Configuration:**
  - `initialView="dayGridMonth"`
  - `headerToolbar`: left `prev,next today`, center `title`, right `dayGridMonth,timeGridWeek,timeGridDay`.
  - Localized Vietnamese buttons: `today: "Hôm nay"`, `month: "Tháng"`, `week: "Tuần"`, `day: "Ngày"`.
  - `selectable={true}`, `selectMirror={true}`, `editable={false}` (drag-and-drop disabled for now), `dayMaxEvents={true}`, `weekends={true}`, `height="auto"`, `contentHeight={680}`.
- **Working Interactions:** Navigating months/weeks/days, jumping to Today, switching between Month/Week/Day views, viewing color-coded timed and all-day events.
- **Placeholder Interactions:**
  - `select` (clicking/dragging date cells) -> unselects and opens modal (`"Tạo sự kiện trên ô lịch"`).
  - `eventClick` (clicking an event) -> opens modal (`"Xem chi tiết / Sửa / Xóa sự kiện"`).

### 3.6. `EventModal` (`frontend/src/components/calendar/EventModal.tsx`)

- **Current Implementation:** A centered system notice dialog (`max-w-md`, backdrop blur) with an `AlertCircle` icon, header `"Thông báo hệ thống"`, message `"Chưa cài đặt chức năng"`, dynamic feature name description, close `X` button, and `"Đã hiểu"` button.
- **Intended Role (per `TODO.md`):** Will become the full Create / Edit / Delete event modal form (title, calendar, category, color, all-day toggle, start/end time, location, recurrence config, reminder minutes, and attendees management).
