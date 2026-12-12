# TASK: Tích hợp Nhắc lịch Tự động qua Discord Bot DM (Backend Scheduler - Phương án B)

Tài liệu này là đặc tả **độc lập** để mở rộng tính năng nhắc lịch cho dự án **Website Theo Dõi Lịch & Sự Kiện** (`calendar-event-tracker`), gửi tin nhắn riêng (**DM**) trực tiếp tới người dùng qua **Discord Bot REST API v10**, hoạt động ổn định trên cả môi trường **Local** (không cần ngrok/domain) lẫn **Deploy** (kể cả server có chế độ ngủ đông).

**Kiến trúc áp dụng (Phương án B):**

* **Backend** chịu trách nhiệm duy nhất trong việc quét sự kiện đến hạn, tạo bản ghi thông báo trong `db.notifications`, và gửi **DM qua Discord Bot REST API v10**.

* **Frontend** (`CalendarPage.tsx`) ngừng tự tạo thông báo; chỉ gọi `GET /api/notifications` định kỳ để đồng bộ badge và danh sách chuông thông báo.

> **Quy tắc bắt buộc (theo `AGENT.md`):**
>
> * Toàn bộ mã nguồn phải viết bằng **TypeScript (`strict: true`)**, **không** tạo file `.js`/`.jsx`, **không** dùng `any`.
>
> * **Không** cài thêm bất kỳ npm package nào (**cấm** cài `discord.js`, `dotenv`, v.v. — dùng `fetch()` và `AbortSignal.timeout()` tích hợp sẵn của Node.js `>=20.0.0`, dùng `fs` để đọc `.env`).
>
> * **Không** thêm Database ngoài/ORM, WebSocket/Realtime (không kết nối Discord Gateway), hay middleware Auth (giữ nguyên `FULL_ACCESS_NO_AUTH`).
>
> * **Không** làm biến đổi hoặc hỏng cấu trúc seed data trong `backend/src/data/db.json`.
>
> * **Không** xóa hàm `getDueReminders` trong `frontend/src/utils/dateUtils.ts` vì đang được unit test cũ kiểm thử.

## 1. Phạm vi File (Scope Control)

### Được phép tạo mới

* `backend/src/utils/env.ts`

* `backend/src/services/notifierService.ts`

* `backend/src/services/reminderScheduler.ts`

* `backend/src/routes/reminders.ts`

* `backend/tests/reminders.test.ts`

* `backend/.env.example`

### Chỉ được sửa tối thiểu

* `backend/src/types/models.ts` — Chỉ thêm 2 trường tùy chọn vào interface gốc của database (`sentInAppReminders?: string[]`, `sentDiscordReminders?: string[]`). **Giữ nguyên** 4 entity `Calendar`, `Event`, `EventAttendee`, `Notification`.

* `backend/src/app.ts` — Chỉ import và mount `app.use('/api/reminders', remindersRouter)`. **Tuyệt đối không** khởi chạy `setInterval` trong file này để tránh treo tiến trình `npm test`.

* `backend/src/server.ts` — Gọi `loadEnv()` trước khi khởi động, gọi `startReminderScheduler()` bên trong callback `app.listen(...)`, và gọi `stopReminderScheduler()` khi nhận tín hiệu `SIGINT` / `SIGTERM`.

* `frontend/src/pages/CalendarPage.tsx` — Chỉ thay vòng lặp `getDueReminders` + `createNotification` bằng vòng lặp gọi `GET /api/notifications` định kỳ.

* `.gitignore` — Đảm bảo `.env` và `backend/.env` đã có trong danh sách bỏ qua.

### Cấm chỉnh sửa

* `backend/src/services/{calendar,event,attendee,notification}Service.ts`

* `backend/src/routes/{calendars,events,attendees,notifications}.ts`

* `backend/src/data/db.json` và `backend/src/data/storage.ts`

* Các file test cũ (`backend/tests/events.api.test.ts`, `frontend/tests/dateUtils.test.ts`)

* `frontend/src/utils/dateUtils.ts` và toàn bộ các component UI khác

## 2. Yêu cầu Cài đặt Chi tiết

### 2.1. Đọc biến môi trường — `backend/src/utils/env.ts` & `backend/.env.example`

* [x] Cài đặt hàm `loadEnv(envFilePath?: string): void`:

  * Mặc định tìm file `.env` tại thư mục gốc của workspace `backend/`.

  * Nếu file không tồn tại: bỏ qua an toàn, không throw error.

  * Nếu tồn tại: đọc từng dòng bằng `fs.readFileSync`, bỏ qua dòng trống và dòng comment (`#`), tách cặp `KEY=VALUE` (gỡ dấu nháy đơn/kép bao quanh `VALUE` nếu có).

  * **Không ghi đè** các biến đã tồn tại sẵn trong `process.env` (ưu tiên env của nền tảng deploy).

* [x] Tạo file `backend/.env.example`:

  ```env
  DISCORD_BOT_TOKEN=
  DISCORD_USER_ID=
  REMINDER_POLL_INTERVAL_MS=60000
  REMINDER_TOLERANCE_MINUTES=2
  REMINDER_TIMEZONE=Asia/Ho_Chi_Minh
  ```

### 2.2. Dịch vụ gửi Discord Bot DM — `backend/src/services/notifierService.ts`

* [x] Hằng số base URL: `const DISCORD_API_BASE = 'https://discord.com/api/v10';`

* [x] Định nghĩa kiểu dữ liệu rõ ràng:

  * `DiscordReminderPayload`: `{ event: Event; occurrenceStart: string; minutesBefore: number; calendarName?: string; targetUserId?: string }`

  * `DiscordMessageBody`: `{ content?: string; embeds?: unknown[] }`

  * `NotifyResult`: `{ status: 'sent' | 'skipped' | 'failed'; reason?: string }`

* [x] Cài đặt cache kênh DM trong bộ nhớ:

  * Dùng `const dmChannelCache = new Map<string, string>()` (ánh xạ `userId -> dmChannelId`) để tránh gọi API mở kênh lặp lại ở mỗi lần nhắc.

  * Export thêm `clearDmChannelCache(): void` phục vụ unit test.

* [x] Cài đặt hàm `formatReminderTime(value: string, isAllDay: boolean, timeZone?: string): string`:

  * Sử dụng `Intl.DateTimeFormat('vi-VN', { timeZone: timeZone || 'Asia/Ho_Chi_Minh', ... })` để hiển thị đúng giờ Việt Nam kể cả khi server deploy chạy UTC.

  * Nếu `isAllDay === true`: hiển thị rõ dạng `"Cả ngày (DD/MM/YYYY)"`.

* [x] Cài đặt hàm `openDiscordDmChannel(botToken: string, userId: string): Promise<string>`:

  * Nếu `dmChannelCache.has(userId)`: trả về luôn ID đã cache.

  * Gọi `POST ${DISCORD_API_BASE}/users/@me/channels` với:

    * Headers: `Authorization: Bot ${botToken}`, `Content-Type: application/json`

    * Body: `JSON.stringify({ recipient_id: userId })`

    * `signal: AbortSignal.timeout(5000)`

  * Nếu `!res.ok`: throw error kèm HTTP status (không log `botToken`).

  * Parse JSON lấy `id` (kiểm tra kiểu `string` an toàn, không dùng `any`), lưu vào `dmChannelCache` và trả về.

* [x] Cài đặt hàm `sendDiscordDm(body: DiscordMessageBody, targetUserId?: string): Promise<NotifyResult>`:

  * Đọc `botToken = process.env.DISCORD_BOT_TOKEN?.trim()` và `userId = (targetUserId ?? process.env.DISCORD_USER_ID)?.trim()`.

  * Nếu thiếu `botToken` **hoặc** `userId`: log cảnh báo nhẹ (`console.warn`) và trả về `{ status: 'skipped', reason: 'DISCORD_BOT_TOKEN or DISCORD_USER_ID is not configured' }`.

  * Lấy `channelId` qua `openDiscordDmChannel(botToken, userId)`.

  * Gửi `POST ${DISCORD_API_BASE}/channels/${channelId}/messages` với:

    * Headers: `Authorization: Bot ${botToken}`, `Content-Type: application/json`

    * Body: `JSON.stringify(body)`

    * `signal: AbortSignal.timeout(5000)`

  * Nếu `res.ok`: trả về `{ status: 'sent' }`.

  * Nếu `res.status === 403 || res.status === 404`: xóa `userId` khỏi `dmChannelCache` để lần sau mở lại kênh mới.

  * Nếu `!res.ok` hoặc có exception (sai token `401`, user tắt DM / không chung server `403`, rate limit `429`, timeout/lỗi mạng): trả về `{ status: 'failed', reason: ... }`, **không** throw làm sập server và **tuyệt đối không** in `botToken` ra log.

* [x] Cài đặt hàm `sendDiscordReminder(payload: DiscordReminderPayload): Promise<NotifyResult>`:

  * Format nội dung bằng Discord Embed gồm: tiêu đề sự kiện, thời gian bắt đầu (giờ VN), mốc nhắc (`"Còn X phút nữa"` hoặc `"Đang diễn ra"`), lịch (nếu có), địa điểm (nếu có), mô tả ngắn (nếu có), và màu viền chuyển từ hex `event.color` sang số nguyên.

  * Gọi `sendDiscordDm({ embeds: [...] }, payload.targetUserId)`.

* [x] *(Mở rộng dễ dàng)* Tham số `targetUserId` giúp sau này dễ dàng lặp qua danh sách người tham dự (`attendees`) có gắn `discordUserId` mà không cần sửa lại hàm gửi.

### 2.3. Bộ lập lịch & Quét nhắc lịch — `backend/src/services/reminderScheduler.ts`

* [x] **Quy tắc tính mốc thời gian (`occurrenceStart`):**

  * Sự kiện có giờ (`isAllDay: false`): So sánh trực tiếp theo chuẩn ISO 8601 UTC.

  * Sự kiện cả ngày (`isAllDay: true`, `YYYY-MM-DD`): Quy ước mốc bắt đầu là **`08:00:00+07:00`** (tương đương `01:00:00.000Z` cùng ngày) để tránh bắn DM lúc nửa đêm.

  * Sự kiện lặp (`recurrence !== null`): Tự cài đặt helper sinh các mốc lặp (`DAILY`, `WEEKLY`, `MONTHLY`, `YEARLY`) tôn trọng `recurrence.count` hoặc `recurrence.endDate` (đặt giới hạn an toàn, ví dụ `maxOccurrences = 365`, để tránh vòng lặp vô hạn).

* [x] **Quy tắc cửa sổ đến hạn (Tolerance Window):**

  * Với mỗi `occurrenceStart` và mỗi `minutesBefore` trong `event.reminderMinutes`, tính `remindAt = occurrenceStartMs - minutesBefore * 60_000`.

  * Đọc `toleranceMinutes` từ tham số hoặc `process.env.REMINDER_TOLERANCE_MINUTES` (mặc định `2` phút).

  * Một mốc được coi là **đến hạn** khi: `remindAt <= nowMs && nowMs - remindAt <= toleranceMinutes * 60_000`.

  * **Chính sách lỡ giờ:** Bỏ qua các mốc đã quá cửa sổ `toleranceMinutes` (không xả hàng loạt tin nhắn cũ khi bật lại máy local hoặc đánh thức server sau thời gian dài).

* [x] **Chống gửi trùng tách biệt (2-layer Deduplication):**

  * Khóa định danh: `dedupeKey = "${event.id}::${occurrenceStart}::${minutesBefore}"`.

  * Khởi tạo an toàn nếu `db.json` cũ chưa có trường: `const sentInApp = db.sentInAppReminders ?? []` và `const sentDiscord = db.sentDiscordReminders ?? []`.

  * **Nhắc lịch trong app (`db.notifications`):**

    * Nếu `dedupeKey` **chưa** có trong `sentInApp`:

      * Tạo bản ghi `Notification` mới (`id: generateId('notif')`, `type: 'REMINDER'`, `eventId: event.id`, `message`, `isRead: false`, `createdAt: now.toISOString()`) và thêm vào `db.notifications`.

      * Thêm `dedupeKey` vào `sentInApp` (đảm bảo dù người dùng xóa thông báo khỏi chuông, scheduler cũng không tạo lại ngay trong chu kỳ kế tiếp).

  * **Nhắc lịch qua Discord DM:**

    * Nếu `dedupeKey` **chưa** có trong `sentDiscord`:

      * Gọi `await sendDiscordReminder(...)`.

      * **Chỉ** thêm `dedupeKey` vào `sentDiscord` khi `result.status === 'sent'`. Nếu `failed` thì chưa ghi khóa để chu kỳ tiếp theo (trong cửa sổ tolerance) có thể thử lại; nếu `skipped` (chưa cấu hình token/user ID) thì không ghi khóa.

  * Chỉ gọi `writeDb(db)` khi thực sự có thay đổi dữ liệu.

* [x] **Chống chạy chồng chéo (Re-entrancy Guard):**

  * Dùng cờ `let isChecking = false` (kèm `try ... finally`) trong `checkAndDispatchReminders(now?: Date)` để tránh 2 lần quét ghi đè `db.json` đồng thời nếu Discord API phản hồi chậm.

* [x] **Giá trị trả về của `checkAndDispatchReminders(now = new Date())`:**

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

* [x] **Vòng lặp quản lý lifecycle:**

  * `startReminderScheduler(intervalMs?: number): void`: Đọc `REMINDER_POLL_INTERVAL_MS` (mặc định `60000` ms). Nếu timer đang chạy thì không tạo thêm timer thứ hai. Gọi `void checkAndDispatchReminders()` trong `setInterval`.

  * `stopReminderScheduler(): void`: Xóa timer bằng `clearInterval` và reset biến handle về `null`.

### 2.4. REST API Endpoints — `backend/src/routes/reminders.ts`

* [x] `POST /api/reminders/check`

  * Gọi `await checkAndDispatchReminders()` (hỗ trợ cron ngoài khi deploy).

  * Trả về HTTP `200` với JSON `ReminderCheckSummary`.

* [x] `POST /api/reminders/test`

  * Đọc tùy chọn `userId` (kiểu `string`, nếu có) từ `req.body` để tiện test; nếu không truyền thì dùng `DISCORD_USER_ID` trong `.env`.

  * Gọi `sendDiscordDm` với tin nhắn kiểm tra kết nối (ví dụ: `"✅ Kết nối nhắc lịch DM từ Calendar & Event Tracker thành công!"`).

  * Trả về:

    * HTTP `200` nếu `status === 'sent'`.

    * HTTP `400` nếu `status === 'skipped'` (thiếu `DISCORD_BOT_TOKEN` hoặc `DISCORD_USER_ID`).

    * HTTP `502` nếu `status === 'failed'` (Discord API báo lỗi hoặc timeout).

### 2.5. Tích hợp vào `app.ts` & `server.ts`

* [x] `backend/src/app.ts`: Mount `app.use('/api/reminders', remindersRouter)`. **Không** gọi `startReminderScheduler()` ở đây.

* [x] `backend/src/server.ts`:

  * Gọi `loadEnv()` ở đầu file.

  * Gọi `startReminderScheduler()` bên trong callback của `app.listen(...)`.

  * Đăng ký `process.on('SIGINT', ...)` và `process.on('SIGTERM', ...)` để gọi `stopReminderScheduler()` và đóng server gọn gàng.

### 2.6. Đồng bộ Frontend (Phương án B) — `frontend/src/pages/CalendarPage.tsx`

* [x] Gỡ bỏ logic `setInterval` gọi `getDueReminders(...)` và `calendarApi.createNotification(...)` ở phía client (cùng ref deduplication đi kèm nếu có) để tránh tạo trùng thông báo với backend.

* [x] Thay bằng `useEffect` chạy `setInterval` mỗi `30000` ms gọi `calendarApi.getNotifications()` và cập nhật state `notifications`.

  * Nếu request poll bị lỗi mạng tạm thời: chỉ `console.error` hoặc bỏ qua nhẹ nhàng, **không** ghi đè state `error` toàn trang làm gián đoạn thao tác xem lịch.

  * Dọn dẹp bằng `clearInterval` khi component unmount.

## 3. Kiểm thử Bắt buộc (`backend/tests/reminders.test.ts`)

Sử dụng **Vitest + Supertest**, tái sử dụng `setDbFilePath` / `resetDbFilePath` (cô lập bằng file `db.reminders.test.tmp.json`), gọi `clearDmChannelCache()` trong `beforeEach`, và mock `globalThis.fetch` (không gọi mạng thật ra Discord).

* [x] **Timed event đến hạn:** Mock bước 1 (`POST .../users/@me/channels`) trả `{ id: 'dm-1' }` và bước 2 (`POST .../channels/dm-1/messages`) trả `{ id: 'msg-1' }`. Kiểm tra header `Authorization: Bot <token>`, tạo đúng 1 bản ghi trong `db.notifications`, và ghi khóa vào cả `sentInAppReminders` và `sentDiscordReminders`.

* [x] **Cache DM channel:** Khi gửi 2 thông báo liên tiếp cho cùng `DISCORD_USER_ID`, endpoint `users/@me/channels` chỉ bị gọi **1 lần**, còn `channels/dm-1/messages` được gọi **2 lần**.

* [x] **All-day event đến hạn:** Khớp đúng mốc `08:00:00+07:00` (`01:00:00.000Z`) trừ đi `reminderMinutes`.

* [x] **Recurring event đến hạn:** Phát hiện được lần lặp thứ 2 trở đi (không chỉ lần đầu tiên).

* [x] **Chống gửi trùng (Idempotency):** Gọi `checkAndDispatchReminders(now)` 2 lần liên tiếp với cùng mốc `now` -> lần 2 có `inAppCreated: 0` và `discord.sent: 0`.

* [x] **Lỡ giờ (quá tolerance window):** Sự kiện đã qua mốc nhắc quá `REMINDER_TOLERANCE_MINUTES` -> bị bỏ qua (`matched: 0`).

* [x] **Thiếu `DISCORD_BOT_TOKEN` hoặc `DISCORD_USER_ID`:** Vẫn tạo thông báo trong app (`inAppCreated: 1`), Discord trả `skipped: 1`, không gọi `fetch`, không throw lỗi.

* [x] **Discord trả lỗi HTTP `403` / `500`:** Thông báo trong app **vẫn** được tạo và lưu vào `sentInAppReminders`, nhưng `sentDiscordReminders` **không** lưu khóa (lần gọi lại tiếp theo thử gửi lại Discord mà không nhân đôi thông báo trong app; nếu `403` thì xóa cache DM channel).

* [x] **API `POST /api/reminders/check`:** Trả về HTTP `200` với đúng cấu trúc `ReminderCheckSummary`.

* [x] **API `POST /api/reminders/test`:** Trả về `400` khi thiếu biến môi trường, `502` khi Discord báo lỗi, và `200` khi mock `fetch` trả thành công.

## 4. Hướng dẫn Cấu hình Local & Deploy (Tham khảo vận hành)

1. **Tạo Discord Bot & lấy Token:**
   * Truy cập *Discord Developer Portal* -> **New Application** -> đặt tên -> vào mục **Bot**.
   * Bấm **Reset Token** để copy `DISCORD_BOT_TOKEN` (không chia sẻ công khai).
2. **Mời Bot vào chung ít nhất 1 Server với bạn:**
   * Vào **OAuth2** -> **URL Generator** -> tick scope `bot` -> copy link mở trên trình duyệt để mời bot vào một server bất kỳ của bạn (bắt buộc để Discord cho phép bot gửi DM).
   * Đảm bảo tài khoản Discord của bạn bật quyền cho phép nhận Direct Messages từ thành viên trong server đó.
3. **Lấy `DISCORD_USER_ID`:**
   * Mở Discord -> *User Settings* -> *Advanced* -> bật **Developer Mode**.
   * Chuột phải vào avatar/tên của bạn -> **Copy User ID**.
4. **Chạy Local (không cần ngrok/domain):**
   * Copy `backend/.env.example` thành `backend/.env`, điền `DISCORD_BOT_TOKEN` và `DISCORD_USER_ID`.
   * Chạy `npm run dev` và test nhanh bằng `POST http://localhost:4000/api/reminders/test`.
   * *Lưu ý:* Tin nhắn chỉ gửi khi máy tính bật (không sleep) và server backend đang chạy.
5. **Chạy Deploy:**
   * Khai báo `DISCORD_BOT_TOKEN` và `DISCORD_USER_ID` trong mục Environment Variables của nền tảng host.
   * Nếu host có chế độ ngủ đông (ví dụ Render Free), cấu hình **cron-job.org** hoặc **GitHub Actions (`schedule`)** gọi `POST https://<domain>/api/reminders/check` mỗi 1–2 phút.
   * Gắn Persistent Disk/Volume nếu host dùng ổ đĩa tạm để tránh mất dữ liệu `db.json` khi restart.

## 5. Checklist Nghiệm thu (Definition of Done)

* [x] `npm test` tại thư mục gốc -> **PASS 100%** (bao gồm toàn bộ test cũ và `backend/tests/reminders.test.ts`).

* [x] `npm run typecheck` -> **0 lỗi** (đúng `strict: true`, không dùng `any`).

* [x] `npm run build` -> Build thành công cả `backend` và `frontend`.

* [x] `git status` xác nhận `backend/src/data/db.json` và các file trong mục **Cấm chỉnh sửa** không bị thay đổi.

* [x] Không có package mới nào được thêm vào `package.json`.