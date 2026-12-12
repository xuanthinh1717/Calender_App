# TASK: Tích hợp Nhắc lịch Tự động qua Discord Webhook (Backend Scheduler - Phương án B)

Tài liệu này là đặc tả **độc lập** để mở rộng tính năng nhắc lịch cho dự án **Website Theo Dõi Lịch & Sự Kiện** (`calendar-event-tracker`), hoạt động ổn định trên cả môi trường **Local** lẫn **Deploy** (kể cả server có chế độ ngủ đông).

**Kiến trúc áp dụng (Phương án B):**
- **Backend** chịu trách nhiệm duy nhất trong việc quét sự kiện đến hạn, tạo bản ghi thông báo trong `db.notifications`, và bắn tin nhắn sang **Discord Incoming Webhook**.
- **Frontend** (`CalendarPage.tsx`) ngừng tự tạo thông báo; chỉ gọi `GET /api/notifications` định kỳ để đồng bộ badge và danh sách chuông thông báo.

> **Quy tắc bắt buộc (theo `AGENT.md`):**
> - Toàn bộ mã nguồn phải viết bằng **TypeScript (`strict: true`)**, **không** tạo file `.js`/`.jsx`, **không** dùng `any`.
> - **Không** cài thêm bất kỳ npm package nào (dùng `fetch()` và `AbortSignal.timeout()` tích hợp sẵn của Node.js `>=20.0.0`, dùng `fs` để đọc `.env`).
> - **Không** thêm Database ngoài/ORM, WebSocket/Realtime, hay middleware Auth (giữ nguyên `FULL_ACCESS_NO_AUTH`).
> - **Không** làm biến đổi hoặc hỏng cấu trúc seed data trong `backend/src/data/db.json`.
> - **Không** xóa hàm `getDueReminders` trong `frontend/src/utils/dateUtils.ts` vì đang được unit test cũ kiểm thử.

---

## 1. Phạm vi File (Scope Control)

### Được phép tạo mới
- `backend/src/utils/env.ts`
- `backend/src/services/notifierService.ts`
- `backend/src/services/reminderScheduler.ts`
- `backend/src/routes/reminders.ts`
- `backend/tests/reminders.test.ts`
- `backend/.env.example`

### Chỉ được sửa tối thiểu
- `backend/src/types/models.ts` — Chỉ thêm 2 trường tùy chọn vào interface gốc của database (`sentInAppReminders?: string[]`, `sentDiscordReminders?: string[]`). **Giữ nguyên** 4 entity `Calendar`, `Event`, `EventAttendee`, `Notification`.
- `backend/src/app.ts` — Chỉ import và mount `app.use('/api/reminders', remindersRouter)`. **Tuyệt đối không** khởi chạy `setInterval` trong file này để tránh treo tiến trình `npm test`.
- `backend/src/server.ts` — Gọi `loadEnv()` trước khi khởi động, gọi `startReminderScheduler()` bên trong callback `app.listen(...)`, và gọi `stopReminderScheduler()` khi nhận tín hiệu `SIGINT` / `SIGTERM`.
- `frontend/src/pages/CalendarPage.tsx` — Chỉ thay vòng lặp `getDueReminders` + `createNotification` bằng vòng lặp gọi `GET /api/notifications` định kỳ.
- `.gitignore` — Đảm bảo `.env` và `backend/.env` đã có trong danh sách bỏ qua.

### Cấm chỉnh sửa
- `backend/src/services/{calendar,event,attendee,notification}Service.ts`
- `backend/src/routes/{calendars,events,attendees,notifications}.ts`
- `backend/src/data/db.json` và `backend/src/data/storage.ts`
- Các file test cũ (`backend/tests/events.api.test.ts`, `frontend/tests/dateUtils.test.ts`)
- `frontend/src/utils/dateUtils.ts` và toàn bộ các component UI khác

---

## 2. Yêu cầu Cài đặt Chi tiết

### 2.1. Đọc biến môi trường — `backend/src/utils/env.ts` & `backend/.env.example`
- [x] Cài đặt hàm `loadEnv(envFilePath?: string): void`:
  - Mặc định tìm file `.env` tại thư mục gốc của workspace `backend/`.
  - Nếu file không tồn tại: bỏ qua an toàn, không throw error.
  - Nếu tồn tại: đọc từng dòng bằng `fs.readFileSync`, bỏ qua dòng trống và dòng comment (`#`), tách cặp `KEY=VALUE` (gỡ dấu nháy đơn/kép bao quanh `VALUE` nếu có).
  - **Không ghi đè** các biến đã tồn tại sẵn trong `process.env` (ưu tiên env của nền tảng deploy).
- [x] Tạo file `backend/.env.example`:
  ```env
  DISCORD_WEBHOOK_URL=
  REMINDER_POLL_INTERVAL_MS=60000
  REMINDER_TOLERANCE_MINUTES=2
  REMINDER_TIMEZONE=Asia/Ho_Chi_Minh
  ```

### 2.2. Dịch vụ gửi Discord Webhook — `backend/src/services/notifierService.ts`
- [x] Định nghĩa kiểu dữ liệu rõ ràng:
  - `DiscordReminderPayload`: `{ event: Event; occurrenceStart: string; minutesBefore: number; calendarName?: string }`
  - `NotifyResult`: `{ status: 'sent' | 'skipped' | 'failed'; reason?: string }`
- [x] Cài đặt hàm `formatReminderTime(value: string, isAllDay: boolean, timeZone?: string): string`:
  - Sử dụng `Intl.DateTimeFormat('vi-VN', { timeZone: timeZone || 'Asia/Ho_Chi_Minh', ... })` để hiển thị đúng giờ Việt Nam kể cả khi server deploy chạy UTC.
  - Nếu `isAllDay === true`: hiển thị rõ dạng `"Cả ngày (DD/MM/YYYY)"`.
- [x] Cài đặt hàm `sendDiscordWebhook(contentPayload: { content?: string; embeds?: unknown[] }): Promise<NotifyResult>`:
  - Đọc `process.env.DISCORD_WEBHOOK_URL?.trim()`.
  - Nếu rỗng: log cảnh báo nhẹ (`console.warn`) và trả về `{ status: 'skipped', reason: 'DISCORD_WEBHOOK_URL is not configured' }`.
  - Gửi `POST` JSON tới webhook URL bằng `globalThis.fetch` với header `Content-Type: application/json` và `signal: AbortSignal.timeout(5000)`.
  - Nếu `res.ok`: trả về `{ status: 'sent' }`.
  - Nếu `!res.ok` hoặc có exception (timeout/lỗi mạng): trả về `{ status: 'failed', reason: ... }`, **không** throw làm sập server.
- [x] Cài đặt hàm `sendDiscordReminder(payload: DiscordReminderPayload): Promise<NotifyResult>`:
  - Format nội dung bằng Discord Embed gồm: tiêu đề sự kiện, thời gian bắt đầu (giờ VN), mốc nhắc (`"Còn X phút nữa"` hoặc `"Đang diễn ra"`), lịch (nếu có), địa điểm (nếu có), mô tả ngắn (nếu có), và màu viền chuyển từ hex `event.color` sang số nguyên.
- [x] *(Mở rộng dễ dàng)* Thiết kế tách biệt để sau này có thể bổ sung thêm kênh khác (ví dụ Telegram) trong cùng file mà không đổi scheduler.

### 2.3. Bộ lập lịch & Quét nhắc lịch — `backend/src/services/reminderScheduler.ts`
- [x] **Quy tắc tính mốc thời gian (`occurrenceStart`):**
  - Sự kiện có giờ (`isAllDay: false`): So sánh trực tiếp theo chuẩn ISO 8601 UTC.
  - Sự kiện cả ngày (`isAllDay: true`, `YYYY-MM-DD`): Quy ước mốc bắt đầu là **`08:00:00+07:00`** (tương đương `01:00:00.000Z` cùng ngày) để tránh bắn thông báo lúc nửa đêm.
  - Sự kiện lặp (`recurrence !== null`): Tự cài đặt helper sinh các mốc lặp (`DAILY`, `WEEKLY`, `MONTHLY`, `YEARLY`) tôn trọng `recurrence.count` hoặc `recurrence.endDate` (đặt giới hạn an toàn, ví dụ `maxOccurrences = 365`, để tránh vòng lặp vô hạn).
- [x] **Quy tắc cửa sổ đến hạn (Tolerance Window):**
  - Với mỗi `occurrenceStart` và mỗi `minutesBefore` trong `event.reminderMinutes`, tính `remindAt = occurrenceStartMs - minutesBefore * 60_000`.
  - Đọc `toleranceMinutes` từ tham số hoặc `process.env.REMINDER_TOLERANCE_MINUTES` (mặc định `2` phút).
  - Một mốc được coi là **đến hạn** khi: `remindAt <= nowMs && nowMs - remindAt <= toleranceMinutes * 60_000`.
  - **Chính sách lỡ giờ:** Bỏ qua các mốc đã quá cửa sổ `toleranceMinutes` (không xả hàng loạt tin nhắn cũ khi bật lại máy local hoặc đánh thức server sau thời gian dài).
- [x] **Chống gửi trùng tách biệt (2-layer Deduplication):**
  - Khóa định danh: `dedupeKey = "${event.id}::${occurrenceStart}::${minutesBefore}"`.
  - Khởi tạo an toàn nếu `db.json` cũ chưa có trường: `const sentInApp = db.sentInAppReminders ?? []` và `const sentDiscord = db.sentDiscordReminders ?? []`.
  - **Nhắc lịch trong app (`db.notifications`):**
    - Nếu `dedupeKey` **chưa** có trong `sentInApp`:
      - Tạo bản ghi `Notification` mới (`id: generateId('notif')`, `type: 'REMINDER'`, `eventId: event.id`, `message`, `isRead: false`, `createdAt: now.toISOString()`) và thêm vào `db.notifications`.
      - Thêm `dedupeKey` vào `sentInApp`. (Cách này đảm bảo dù người dùng xóa thông báo khỏi chuông, scheduler cũng không tạo lại ngay trong chu kỳ kế tiếp).
  - **Nhắc lịch qua Discord:**
    - Nếu `dedupeKey` **chưa** có trong `sentDiscord`:
      - Gọi `await sendDiscordReminder(...)`.
      - **Chỉ** thêm `dedupeKey` vào `sentDiscord` khi `result.status === 'sent'`. Nếu `failed` thì chưa ghi khóa để chu kỳ tiếp theo (trong cửa sổ tolerance) có thể thử lại; nếu `skipped` (chưa cấu hình URL) thì không ghi khóa.
  - Chỉ gọi `writeDb(db)` khi thực sự có thay đổi dữ liệu.
- [x] **Chống chạy chồng chéo (Re-entrancy Guard):**
  - Dùng cờ `let isChecking = false` (kèm `try ... finally`) trong `checkAndDispatchReminders(now?: Date)` để tránh 2 lần quét ghi đè `db.json` đồng thời nếu webhook phản hồi chậm.
- [x] **Giá trị trả về của `checkAndDispatchReminders(now = new Date())`:**
  ```ts
  export interface ReminderCheckSummary {
    checkedAt: string;
    matched: number;
    inAppCreated: number;
    discord: {
      sent: number;
      skipped: number;
      failed: number;
    };
  }
  ```
- [x] **Vòng lặp quản lý lifecycle:**
  - `startReminderScheduler(intervalMs?: number): void`: Đọc `REMINDER_POLL_INTERVAL_MS` (mặc định `60000` ms). Nếu timer đang chạy thì không tạo thêm timer thứ hai. Gọi `void checkAndDispatchReminders()` trong `setInterval`.
  - `stopReminderScheduler(): void`: Xóa timer bằng `clearInterval` và reset biến handle về `null`.

### 2.4. REST API Endpoints — `backend/src/routes/reminders.ts`
- [x] `POST /api/reminders/check`
  - Gọi `await checkAndDispatchReminders()` (hỗ trợ cron ngoài khi deploy).
  - Trả về HTTP `200` với JSON `ReminderCheckSummary`.
- [x] `POST /api/reminders/test`
  - Gọi `sendDiscordWebhook` với một tin nhắn kiểm tra kết nối (ví dụ: `"✅ Kết nối nhắc lịch từ Calendar & Event Tracker thành công!"`).
  - Trả về:
    - HTTP `200` nếu `status === 'sent'`.
    - HTTP `400` nếu `status === 'skipped'` (chưa cấu hình `DISCORD_WEBHOOK_URL`).
    - HTTP `502` nếu `status === 'failed'` (Discord báo lỗi hoặc timeout).

### 2.5. Tích hợp vào `app.ts` & `server.ts`
- [x] `backend/src/app.ts`: Mount `app.use('/api/reminders', remindersRouter)`. **Không** gọi `startReminderScheduler()` ở đây.
- [x] `backend/src/server.ts`:
  - Gọi `loadEnv()` ở đầu file.
  - Gọi `startReminderScheduler()` bên trong callback của `app.listen(...)`.
  - Đăng ký `process.on('SIGINT', ...)` và `process.on('SIGTERM', ...)` để gọi `stopReminderScheduler()` và đóng server gọn gàng.

### 2.6. Đồng bộ Frontend (Phương án B) — `frontend/src/pages/CalendarPage.tsx`
- [x] Gỡ bỏ logic `setInterval` gọi `getDueReminders(...)` và `calendarApi.createNotification(...)` ở phía client (cùng ref deduplication đi kèm nếu có) để tránh tạo trùng thông báo với backend.
- [x] Thay bằng `useEffect` chạy `setInterval` mỗi `30000` ms gọi `calendarApi.getNotifications()` và cập nhật state `notifications`.
  - Nếu request poll bị lỗi mạng tạm thời: chỉ `console.error` hoặc bỏ qua nhẹ nhàng, **không** ghi đè state `error` toàn trang làm gián đoạn thao tác xem lịch.
  - Dọn dẹp bằng `clearInterval` khi component unmount.

---

## 3. Kiểm thử Bắt buộc (`backend/tests/reminders.test.ts`)

Sử dụng **Vitest + Supertest**, tái sử dụng `setDbFilePath` / `resetDbFilePath` (cô lập bằng file `db.reminders.test.tmp.json`) và mock `globalThis.fetch` (không gọi mạng thật ra Discord).

- [x] **Timed event đến hạn:** Tạo đúng 1 bản ghi trong `db.notifications`, gọi `fetch` 1 lần tới `DISCORD_WEBHOOK_URL`, ghi khóa vào cả `sentInAppReminders` và `sentDiscordReminders`.
- [x] **All-day event đến hạn:** Khớp đúng mốc `08:00:00+07:00` (`01:00:00.000Z`) trừ đi `reminderMinutes`.
- [x] **Recurring event đến hạn:** Phát hiện được lần lặp thứ 2 trở đi (không chỉ lần đầu tiên).
- [x] **Chống gửi trùng (Idempotency):** Gọi `checkAndDispatchReminders(now)` 2 lần liên tiếp với cùng mốc `now` -> lần 2 có `inAppCreated: 0` và `discord.sent: 0`, `fetch` chỉ được gọi tổng cộng 1 lần.
- [x] **Lỡ giờ (quá tolerance window):** Sự kiện đã qua mốc nhắc quá `REMINDER_TOLERANCE_MINUTES` -> bị bỏ qua (`matched: 0`).
- [x] **Thiếu `DISCORD_WEBHOOK_URL`:** Vẫn tạo thông báo trong app (`inAppCreated: 1`), Discord trả `skipped: 1`, không gọi `fetch`, không throw lỗi.
- [x] **Discord trả lỗi HTTP `500`:** Thông báo trong app **vẫn** được tạo và lưu vào `sentInAppReminders`, nhưng `sentDiscordReminders` **không** lưu khóa (lần gọi lại tiếp theo thử gửi lại Discord mà không nhân đôi thông báo trong app).
- [x] **API `POST /api/reminders/check`:** Trả về HTTP `200` với đúng cấu trúc `ReminderCheckSummary`.
- [x] **API `POST /api/reminders/test`:** Trả về `400` khi thiếu webhook URL và `200` khi mock `fetch` trả thành công.

---

## 4. Hướng dẫn Cấu hình Local & Deploy (Tham khảo vận hành)

- **Lấy Discord Webhook URL:** Vào kênh Discord -> *Edit Channel* -> *Integrations* -> *Webhooks* -> *New Webhook* -> *Copy Webhook URL*.
- **Chạy Local:** Copy `backend/.env.example` thành `backend/.env`, dán `DISCORD_WEBHOOK_URL`, chạy `npm run dev`. Thông báo chỉ gửi khi máy bật và server backend đang chạy.
- **Chạy Deploy:**
  - Khai báo `DISCORD_WEBHOOK_URL` trong mục Environment Variables của nền tảng host.
  - Nếu host có chế độ ngủ đông (ví dụ Render Free), cấu hình **cron-job.org** hoặc **GitHub Actions (`schedule`)** gọi `POST https://<domain>/api/reminders/check` mỗi 1–2 phút.
  - Lưu ý gắn Persistent Disk/Volume nếu host dùng ổ đĩa tạm để tránh mất dữ liệu `db.json` khi restart.

---

## 5. Checklist Nghiệm thu (Definition of Done)

- [x] `npm test` tại thư mục gốc -> **PASS 100%** (bao gồm toàn bộ test cũ và `backend/tests/reminders.test.ts`).
- [x] `npm run typecheck` -> **0 lỗi** (đúng `strict: true`, không dùng `any`).
- [x] `npm run build` -> Build thành công cả `backend` và `frontend`.
- [x] `git status` xác nhận `backend/src/data/db.json` và các file trong mục **Cấm chỉnh sửa** không bị thay đổi.
- [x] Không có package mới nào được thêm vào `package.json`.