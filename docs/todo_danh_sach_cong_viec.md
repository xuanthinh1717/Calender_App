# TODO.md - Danh sách các hàm & chức năng cần cài đặt (Full Specification)

Tài liệu này liệt kê toàn bộ các hàm (functions), REST API endpoints, giao diện (UI components), quy tắc nghiệp vụ và kiểm thử cần cài đặt cho dự án **Website Theo Dõi Lịch & Sự Kiện** (`calendar-event-tracker`).

> **Lưu ý bắt buộc cho Agent (theo `AGENT.md`):**
> - Chỉ sử dụng **TypeScript (`strict: true`)**, không thêm file `.js`/`.jsx`, không lạm dụng `any`.
> - **Không** cài thêm Database ngoài/ORM, WebSocket/Realtime, hoặc thư viện Auth.
> - **Không** phá vỡ các API, component, types đã hoạt động ổn định.
> - **Không** làm biến đổi dữ liệu mẫu gốc trong `backend/src/data/db.json`.

---

## Phần 1: Backend (`/backend`)

### 1.1. Quản lý Sự kiện (`Event`) — `backend/src/services/eventService.ts` & `backend/src/routes/events.ts`
*Hiện tại chỉ mới cài đặt hàm `getAllEvents()` trả về toàn bộ danh sách sự kiện gốc.*

- [x] **`normalizeEventTime(value: string, isAllDay: boolean): string`** (`eventService.ts`)
  - Nếu `isAllDay === true`: Kiểm tra hợp lệ và trả về định dạng ngày `YYYY-MM-DD`.
  - Nếu `isAllDay === false`: Kiểm tra hợp lệ và trả về định dạng chuẩn ISO 8601 UTC (`YYYY-MM-DDTHH:mm:ss.sssZ`).
  - Nếu chuỗi ngày giờ không hợp lệ: `throw new Error(...)`.
- [x] **`validateTimeRange(startTime: string, endTime: string, isAllDay: boolean): void`** (`eventService.ts`)
  - Kiểm tra `endTime` phải lớn hơn hoặc bằng `startTime`. Nếu `endTime < startTime` thì `throw new Error(...)`.
- [x] **`getAllEvents(filters?: EventFilterParams): Event[]`** (`eventService.ts` & `GET /api/events`)
  - Mở rộng lọc danh sách sự kiện theo query params:
    - `calendarId`: Lọc chính xác theo ID lịch.
    - `category`: Lọc theo danh mục (không phân biệt hoa thường).
    - `search`: Tìm kiếm từ khóa (không phân biệt hoa thường) trong `title`, `description`, hoặc `location`.
- [x] **`getEventById(id: string): Event | undefined`** (`eventService.ts` & `GET /api/events/:id`)
  - Tìm sự kiện theo `id` trong `db.json`. Trả về HTTP `200` nếu tìm thấy, HTTP `404` nếu không tồn tại.
- [x] **`createEvent(input: CreateEventInput): Event`** (`eventService.ts` & `POST /api/events`)
  - Kiểm tra `title`, `calendarId`, `startTime`, `endTime` không được rỗng (trả về HTTP `400` nếu thiếu/rỗng).
  - Kiểm tra khóa ngoại: `calendarId` phải tồn tại trong `db.calendars` (nếu không tồn tại trả về HTTP `400`).
  - Chuẩn hóa `startTime`, `endTime` bằng `normalizeEventTime` và kiểm tra bằng `validateTimeRange` (lỗi trả về HTTP `400`).
  - Sinh `id` mới (`generateId('evt')`), gán `updatedAt = new Date().toISOString()`, lưu vào `db.json` và trả về HTTP `201`.
- [x] **`updateEvent(id: string, input: UpdateEventInput): Event | null`** (`eventService.ts` & `PUT /api/events/:id`)
  - Tìm sự kiện theo `id` (không thấy trả về `null` -> HTTP `404`).
  - Nếu `title` được gửi lên nhưng rỗng -> trả về HTTP `400`.
  - Nếu `calendarId` được thay đổi, kiểm tra `calendarId` mới phải tồn tại trong `db.calendars` (không tồn tại -> HTTP `400`).
  - **Merge dữ liệu trước khi validate thời gian:** Kết hợp `isAllDay`, `startTime`, `endTime` mới với dữ liệu cũ của sự kiện (phòng trường hợp request chỉ gửi một phần trường), sau đó chạy lại `normalizeEventTime` và `validateTimeRange` (lỗi -> HTTP `400`).
  - Cập nhật `updatedAt = new Date().toISOString()`, lưu vào `db.json` và trả về HTTP `200`.
- [x] **`deleteEvent(id: string): boolean`** (`eventService.ts` & `DELETE /api/events/:id`)
  - Xóa sự kiện theo `id` khỏi `db.events` (không thấy trả về `false` -> HTTP `404`).
  - Xóa dây chuyền (cascade) toàn bộ `attendees` và `notifications` có `eventId === id`. Trả về HTTP `204`.

---

### 1.2. Quản lý Lịch (`Calendar`) — `backend/src/services/calendarService.ts` & `backend/src/routes/calendars.ts`
*Hiện tại chỉ mới cài đặt hàm `getAllCalendars()` (`GET /api/calendars`).*

- [x] **`getCalendarById(id: string): Calendar | undefined`** (`calendarService.ts` & `GET /api/calendars/:id`)
  - Tìm lịch theo `id`, trả về HTTP `200` hoặc `404`.
- [x] **`createCalendar(input: CreateCalendarInput): Calendar`** (`calendarService.ts` & `POST /api/calendars`)
  - Kiểm tra `name` không được rỗng (nếu rỗng trả về HTTP `400`).
  - Nếu `isDefault === true`: Đặt tất cả các lịch khác trong `db.calendars` thành `isDefault: false`.
  - Sinh `id` mới (`generateId('cal')`), mặc định `isVisible: true`, lưu vào `db.json` và trả về HTTP `201`.
- [x] **`updateCalendar(id: string, input: UpdateCalendarInput): Calendar | null`** (`calendarService.ts` & `PUT /api/calendars/:id`)
  - Tìm lịch theo `id` (không thấy trả về `null` -> HTTP `404`).
  - Nếu `name` được gửi lên nhưng rỗng -> trả về HTTP `400`.
  - **Đồng bộ `isDefault`:** Nếu cập nhật `isDefault: true`, đặt tất cả các lịch khác thành `isDefault: false`.
  - Cập nhật `name`, `description`, `color`, `isVisible`, `isDefault`, lưu vào `db.json` và trả về HTTP `200`.
- [x] **`deleteCalendar(id: string): boolean`** (`calendarService.ts` & `DELETE /api/calendars/:id`)
  - Tìm lịch theo `id` (không thấy trả về `false` -> HTTP `404`).
  - **Chính sách lịch mặc định:** Chặn xóa lịch có `isDefault === true` (trả về HTTP `400` với thông báo rõ ràng) để đồng bộ với hành vi ẩn nút xóa trên UI.
  - Xóa lịch và xóa dây chuyền (cascade) toàn bộ `events` thuộc lịch đó, cùng `attendees` và `notifications` thuộc các `events` bị xóa. Trả về HTTP `204`.

---

### 1.3. Quản lý Người tham dự (`EventAttendee`) — `backend/src/services/attendeeService.ts` & `backend/src/routes/attendees.ts`

- [x] **`getAttendees(eventId?: string): EventAttendee[]`** (`attendeeService.ts` & `GET /api/attendees`)
  - Lấy danh sách người tham dự (lọc theo `?eventId=...` nếu có). Trả về HTTP `200`.
- [x] **`createAttendee(input: CreateAttendeeInput): EventAttendee`** (`attendeeService.ts` & `POST /api/attendees`)
  - Kiểm tra `eventId` không rỗng và phải tồn tại trong `db.events` (không tồn tại -> HTTP `400`).
  - Kiểm tra `email` không rỗng và đúng định dạng email cơ bản (sai định dạng -> HTTP `400`).
  - Tạo bản ghi mới với `id` (`generateId('att')`) và trạng thái mặc định `'PENDING'`, lưu vào `db.json` và trả về HTTP `201`.
- [x] **`updateAttendeeStatus(id: string, status: AttendeeStatus): EventAttendee | null`** (`attendeeService.ts` & `PATCH /api/attendees/:id`)
  - Kiểm tra `status` phải thuộc một trong 3 giá trị `'PENDING' | 'ACCEPTED' | 'DECLINED'` (sai -> HTTP `400`).
  - Tìm và cập nhật bản ghi, trả về HTTP `200` hoặc `404`.
- [x] **`deleteAttendee(id: string): boolean`** (`attendeeService.ts` & `DELETE /api/attendees/:id`)
  - Xóa người tham dự theo `id`, trả về HTTP `204` hoặc `404`.

---

### 1.4. Quản lý Thông báo nhắc lịch (`Notification`) — `backend/src/services/notificationService.ts` & `backend/src/routes/notifications.ts`

- [x] **Kiểm tra thứ tự route trong `routes/notifications.ts`:**
  - Đảm bảo `PATCH /api/notifications/read-all` được khai báo **trước** `PATCH /api/notifications/:id/read` để Express không hiểu nhầm `read-all` là `:id`.
- [x] **`getAllNotifications(): Notification[]`** (`notificationService.ts` & `GET /api/notifications`)
  - Trả về danh sách thông báo sắp xếp theo `createdAt` mới nhất lên đầu. Trả về HTTP `200`.
- [x] **`createNotification(input: CreateNotificationInput): Notification`** (`notificationService.ts` & `POST /api/notifications`)
  - Kiểm tra `message` không rỗng và `eventId` tồn tại trong `db.events` (nếu lỗi -> HTTP `400`).
  - Tạo thông báo mới (`id: generateId('notif')`, `type: 'REMINDER'`, `isRead: false`, `createdAt: new Date().toISOString()`), lưu vào `db.json` và trả về HTTP `201`.
- [x] **`markNotificationRead(id: string, isRead?: boolean): Notification | null`** (`notificationService.ts` & `PATCH /api/notifications/:id/read`)
  - Hỗ trợ cả đánh dấu đã đọc và chưa đọc: gán `notification.isRead = isRead ?? true` (đọc từ `req.body.isRead` nếu có).
  - Trả về HTTP `200` nếu thành công, HTTP `404` nếu không tìm thấy `id`.
- [x] **`markAllNotificationsRead(): Notification[]`** (`notificationService.ts` & `PATCH /api/notifications/read-all`)
  - Đánh dấu toàn bộ thông báo trong `db.json` là `isRead: true` và trả về HTTP `200` cùng danh sách đã cập nhật.
- [x] **`deleteNotification(id: string): boolean`** (`notificationService.ts` & `DELETE /api/notifications/:id`)
  - Xóa 1 thông báo theo `id`, trả về HTTP `204` hoặc `404`.

---

## Phần 2: Frontend (`/frontend`)

### 2.1. Các hàm tiện ích tính toán Ngày tháng & Sự kiện — `frontend/src/utils/dateUtils.ts`
*Được kiểm thử trực tiếp bởi `frontend/tests/dateUtils.test.ts`.*

- [x] **`formatDateOnly(input: Date | string): string`**
  - Chuyển đổi `Date` hoặc chuỗi ngày về định dạng `YYYY-MM-DD`. Throw error nếu input không hợp lệ.
- [x] **`formatToIsoUtc(input: Date | string): string`**
  - Chuyển đổi `Date` hoặc chuỗi thời gian về chuẩn ISO UTC (`YYYY-MM-DDTHH:mm:ss.sssZ`). Throw error nếu input không hợp lệ.
- [x] **`toFormInputValue(value: string, isAllDay: boolean): string`**
  - Chuyển đổi giá trị từ `db.json` sang định dạng hiển thị cho `<input type="date">` (`YYYY-MM-DD`) hoặc `<input type="datetime-local">` (`YYYY-MM-DDTHH:mm` theo giờ local).
- [x] **`fromFormInputValue(value: string, isAllDay: boolean): string`**
  - Chuyển đổi ngược giá trị từ `<input>` sang `YYYY-MM-DD` (nếu `isAllDay: true`) hoặc ISO 8601 UTC (nếu `isAllDay: false`).
- [x] **`calculateEventDurationMinutes(startTime: string, endTime: string, isAllDay: boolean): number`**
  - Tính tổng thời lượng sự kiện theo phút.
  - Với sự kiện cả ngày (`isAllDay: true`): tính bao gồm cả ngày bắt đầu và ngày kết thúc (ví dụ `2026-11-06` đến `2026-11-07` là 2 ngày $= 2 \times 1440 = 2880$ phút).
- [x] **`expandRecurringEvent(event: Event, maxOccurrences = 52): CalendarDisplayEvent[]`**
  - Nếu `event.recurrence === null`: trả về mảng gồm 1 phần tử (`isRecurringInstance: false`).
  - Nếu có `recurrence`: nhân bản theo `DAILY`, `WEEKLY`, `MONTHLY`, `YEARLY` dựa trên `recurrence.count` hoặc `recurrence.endDate` (giới hạn tối đa `maxOccurrences`). Gắn `isRecurringInstance: true` cho các bản sao (giữ reference về `id` sự kiện gốc).
- [x] **`filterEvents(events: Event[], options: EventFilterOptions): Event[]`**
  - Lọc theo tập lịch đang bật (`visibleCalendarIds`).
  - Lọc theo `searchQuery` (không phân biệt hoa thường, tìm trong `title`, `description`, `location`).
  - Lọc theo `category` (bỏ qua nếu rỗng hoặc là `"ALL"`).
- [x] **`getDueReminders(events: Event[], now: Date, toleranceMinutes = 1): DueReminderItem[]`**
  - So sánh `now` với `startTime` và từng mốc trong `reminderMinutes` để trả về danh sách nhắc lịch đến hạn trong khoảng sai số `toleranceMinutes`.

---

### 2.2. Các hàm gọi REST API — `frontend/src/api/calendarApi.ts`
*Hiện tại chỉ mới cài đặt `requestJson<T>()`, `getCalendars()` và `getEvents()`.*

- [x] **Events API:**
  - Mở rộng `getEvents(filters?: EventFilterParams)` để hỗ trợ truyền query string (`calendarId`, `category`, `search`) khi cần.
  - Cài đặt `createEvent`, `updateEvent`, `deleteEvent`.
- [x] **Calendars API:** `createCalendar`, `updateCalendar`, `deleteCalendar`.
- [x] **Attendees API:** `getAttendees`, `addAttendee`, `updateAttendeeStatus`, `deleteAttendee`.
- [x] **Notifications API:** `getNotifications`, `createNotification`, `markNotificationRead`, `markAllNotificationsRead`, `deleteNotification`.

---

### 2.3. Các Component Giao diện — `frontend/src/components/` & `frontend/src/pages/CalendarPage.tsx`

- [x] **`EventModal.tsx` (`src/components/calendar/EventModal.tsx`)**
  - Thay thế popup thông báo placeholder bằng form **Tạo mới / Xem chi tiết / Chỉnh sửa / Xóa sự kiện**:
    - Các trường: `title`, chọn `calendarId`, `category`, `color`, toggle `isAllDay`, `startTime`, `endTime` (dùng `toFormInputValue` / `fromFormInputValue`), `location`, `description`.
    - Cấu hình lặp lại `recurrence`: không lặp / `DAILY` / `WEEKLY` / `MONTHLY` / `YEARLY`, kèm tùy chọn `count` hoặc `endDate`.
    - Chọn/nhập các mốc nhắc lịch `reminderMinutes` (ví dụ: 5, 10, 15, 30, 60, 1440 phút).
    - **Quản lý người tham dự (`EventAttendee`)** khi đang xem/sửa sự kiện: hiển thị danh sách, thêm người tham dự theo email, đổi trạng thái RSVP (`PENDING` / `ACCEPTED` / `DECLINED`), xóa người tham dự.
    - Hiển thị thông báo lỗi validation inline khi submit dữ liệu không hợp lệ.
    - Xác nhận trước khi xóa sự kiện.
- [x] **`SidebarCalendars.tsx` (`src/components/calendar/SidebarCalendars.tsx`)**
  - **Thêm lịch:** Gắn chức năng cho nút `"+ Thêm lịch"` (mở modal/form inline nhập `name`, `description`, `color`, tùy chọn `isDefault`).
  - **Chỉnh sửa lịch:** Bổ sung nút sửa (icon `Pencil`) cho mỗi lịch để cập nhật `name`, `description`, `color`, `isDefault` qua `PUT /api/calendars/:id`.
  - **Ẩn/hiện lịch:** Gọi `PUT /api/calendars/:id` để toggle `isVisible`; đổi icon tương ứng (`Eye` khi hiện, `EyeOff` + làm mờ dòng khi ẩn).
  - **Xóa lịch:** Ẩn nút xóa với lịch `isDefault === true`; khi bấm xóa lịch khác, hiển thị hộp thoại xác nhận (cảnh báo sẽ xóa toàn bộ sự kiện thuộc lịch đó) trước khi gọi `DELETE /api/calendars/:id`.
  - **Danh sách sự kiện:** Click vào từng sự kiện để mở `EventModal` ở chế độ xem/chỉnh sửa.
- [x] **`Navbar.tsx` (`src/components/layout/Navbar.tsx`)**
  - **Gỡ bỏ thuộc tính `readOnly`** khỏi ô tìm kiếm sự kiện và gắn `value` + `onChange`.
  - Chuyển nút `"Tất cả danh mục"` thành dropdown/`<select>` cho phép lọc theo các danh mục hiện có (Work, Meeting, Personal, Health, Study, hoặc sinh động từ dữ liệu).
  - Gắn nút `"+ Tạo sự kiện"` để mở `EventModal` ở chế độ tạo mới.
- [x] **`NotificationBell.tsx` (`src/components/layout/NotificationBell.tsx`)**
  - Hiển thị badge đếm số thông báo chưa đọc (`isRead === false`).
  - Click để mở/đóng dropdown danh sách thông báo (sắp xếp mới nhất lên đầu, phân biệt rõ trạng thái đã đọc / chưa đọc).
  - Bổ sung nút **"Đánh dấu tất cả đã đọc"** (`markAllNotificationsRead`).
  - Cho phép toggle đã đọc/chưa đọc từng thông báo (`markNotificationRead`) và xóa từng thông báo (`deleteNotification`).
- [x] **`CalendarView.tsx` (`src/components/calendar/CalendarView.tsx`)**
  - **Bật `editable={true}`** trên FullCalendar.
  - **Xử lý ngày kết thúc sự kiện cả ngày (`all-day`):** FullCalendar dùng `end` theo kiểu *exclusive* (không bao gồm ngày cuối), nên khi map sự kiện `isAllDay: true` lên FullCalendar cần cộng thêm 1 ngày cho `end` để sự kiện nhiều ngày hiển thị đúng; ngược lại khi kéo-thả/resize xong cần trừ lại 1 ngày trước khi lưu về backend.
  - Gắn `select`: mở `EventModal` tạo mới với `startTime` / `endTime` / `isAllDay` điền sẵn từ ô vừa chọn.
  - Gắn `eventClick`: mở `EventModal` chỉnh sửa **sự kiện gốc** (nếu click vào bản sao `isRecurringInstance: true`, hiển thị ghi chú rõ đang chỉnh sửa chuỗi sự kiện lặp).
  - Gắn `eventDrop` & `eventResize`: cập nhật lại thời gian qua `PUT /api/events/:id` (với bản sao `isRecurringInstance: true`, chặn kéo-thả/resize hoặc `revert()` kèm thông báo hướng dẫn sửa từ sự kiện gốc để tránh lệch chuỗi).
- [x] **`CalendarPage.tsx` (`src/pages/CalendarPage.tsx`)**
  - Bổ sung gọi `calendarApi.getNotifications()` vào `Promise.all` khi khởi tạo trang để badge chuông hiển thị ngay lập tức.
  - Kết nối `filterEvents` và `expandRecurringEvent` trong `useMemo` để truyền dữ liệu đã lọc và đã nhân bản lặp sang `CalendarView` (và danh sách sự kiện đã lọc sang `SidebarCalendars`).
  - **Polling nhắc lịch (`setInterval`):** Định kỳ (ví dụ mỗi 30 giây) gọi `getDueReminders(events, new Date())`. Cài đặt cơ chế **chống bắn trùng (deduplication)** (lưu tập key `${eventId}_${startTime}_${minutesBefore}` trong `useRef<Set<string>>` kết hợp kiểm tra danh sách `notifications` hiện có) trước khi gọi `createNotification`. Nhớ `clearInterval` khi unmount.
  - **Dọn dẹp placeholder:** Gỡ bỏ hoàn toàn state `unimplementedModal` và popup `"Chưa cài đặt chức năng"` sau khi nối xong toàn bộ chức năng.

---

## Phần 3: Kiểm thử bổ sung (theo `AGENT.md`)

Ngoài việc đảm bảo **25 test có sẵn** (14 Backend API tests + 11 Frontend unit tests) PASS 100%, bổ sung các test case còn thiếu:

- [x] **Backend API Tests (`backend/tests/`):**
  - `GET /api/events?category=...` (lọc không phân biệt hoa thường).
  - `GET /api/calendars/:id` (`200` & `404`).
  - `POST /api/calendars` & `PUT /api/calendars/:id` (validation `name` rỗng -> `400`, đồng bộ reset `isDefault` của lịch khác).
  - `DELETE /api/calendars/:id` (xóa dây chuyền `events`, `attendees`, `notifications`; chặn xóa lịch mặc định -> `400`; không tồn tại -> `404`).
  - `POST /api/events` & `PUT /api/events/:id` với `calendarId` không tồn tại -> `400`.
  - `POST /api/attendees` (email sai định dạng / `eventId` không tồn tại -> `400`), `PATCH /api/attendees/:id` (`status` không hợp lệ -> `400`), `DELETE /api/attendees/:id` (`204` & `404`).
  - `PATCH /api/notifications/:id/read` (toggle read/unread & `404`), `DELETE /api/notifications/:id` (`204` & `404`).
- [x] **Frontend Unit Tests (`frontend/tests/dateUtils.test.ts`):**
  - `toFormInputValue` và `fromFormInputValue` (cho cả `isAllDay: true` và `isAllDay: false`).
  - `expandRecurringEvent` với `MONTHLY` và `YEARLY`.
  - Input ngày giờ không hợp lệ cho `formatDateOnly` / `formatToIsoUtc`.

---

## Phần 4: Checklist Nghiệm thu (Definition of Done)

- [x] Chạy `npm test` tại thư mục gốc -> **PASS 100%** (tất cả test cũ và test mới).
- [x] Chạy `npm run typecheck` -> **0 lỗi** (đúng `strict: true`, không lạm dụng `any`).
- [x] Chạy `npm run build` -> Build thành công cả `backend` và `frontend`.
- [x] Kiểm tra `backend/src/data/db.json` -> Seed data gốc không bị sửa đổi hay xóa sau khi chạy test.
- [x] Không còn chuỗi lỗi hoặc popup `"Chưa cài đặt chức năng"` / HTTP `501` nào sót lại trong codebase.
- [x] Không cài thêm thư viện bị cấm trong `package.json`.