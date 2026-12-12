# Discord Bot DM Reminder — Setup & Deployment Guide

This guide gives you complete step-by-step instructions to create a Discord Bot, connect it to **Calendar & Event Tracker** for direct-message (**DM**) reminders, test it locally (no `ngrok` or public domain required), and deploy it 24/7 to the cloud.

---

## How the Bot Works (Architecture)

- **Zero extra libraries / Zero WebSocket Gateway:** The backend communicates directly with **Discord REST API v10** (`https://discord.com/api/v10`) using Node.js 20's built-in `fetch()` and `AbortSignal.timeout(5000)`. You do **not** need `discord.js` or an always-on Gateway socket.
- **2-Step DM Flow (with Caching):**
  1. Opens a DM channel with your user ID via `POST /users/@me/channels` and caches the returned `dmChannelId` in memory.
  2. Sends a color-coded **Discord Embed** via `POST /channels/{dmChannelId}/messages`.
- **Single Source of Truth (Backend Scheduler):**
  - The backend scans due reminders every `60` seconds (`REMINDER_POLL_INTERVAL_MS`).
  - Creates in-app notifications in `db.json` and sends Discord DMs with **2-layer deduplication** (`sentInAppReminders` & `sentDiscordReminders`).
  - Frontend (`CalendarPage.tsx`) syncs notifications every `30` seconds via `GET /api/notifications`.
  - All-day events are anchored at **08:00 AM (`Asia/Ho_Chi_Minh` / UTC+7)** so DMs are not sent at midnight.

---

## Part 1: Create Your Discord Bot & Get `DISCORD_BOT_TOKEN`

1. Go to the **Discord Developer Portal**: <https://discord.com/developers/applications>
2. Sign in with your Discord account and click **New Application** (top-right).
3. Enter a name (for example: `Calendar Reminder Bot`), agree to the terms, and click **Create**.
4. In the left sidebar, click **Bot**.
5. *(Optional)* Customize the bot's **Username** and upload an **Icon**.
6. Under **Token**, click **Reset Token** -> confirm **Yes, do it!** (enter 2FA code if enabled).
7. Click **Copy** to save your `DISCORD_BOT_TOKEN` securely.

> **Important Notes:**
> - **No Privileged Gateway Intents are required** (leave Presence, Server Members, and Message Content Intents OFF) because this integration only sends outbound REST API v10 DMs.
> - **Never share or commit `DISCORD_BOT_TOKEN`** to GitHub or public repos. If leaked, immediately click **Reset Token** in the Developer Portal.

---

## Part 2: Invite the Bot to a Shared Server & Allow DMs

> **Why is this required?** Discord's anti-spam policy blocks bots from DMing any user unless **the bot and the user share at least one server**.

1. In the **Discord Developer Portal**, open your application -> click **OAuth2** -> **URL Generator** in the left sidebar.
2. Under **Scopes**, check **`bot`**.
3. Under **Bot Permissions**, you do **not** need Administrator or any special permissions (sending DMs requires zero server permissions).
4. Scroll to the bottom, copy the **Generated URL**, and open it in your browser.
5. Select **any server you are in** (recommended: create a private server with just yourself, e.g., `My Personal Workspace`) -> click **Continue** -> **Authorize**.
6. Verify your bot now appears in the server's member list. *(It is completely normal for the bot to show as **Offline** — REST-only bots do not maintain a Gateway presence, yet can still send DMs anytime!)*
7. **Check your DM Privacy Settings:**
   - Right-click the shared server icon in Discord -> **Privacy Settings**.
   - Make sure **Direct Messages** is toggled **ON**.

---

## Part 3: Get Your `DISCORD_USER_ID`

1. Open Discord (Desktop or Web).
2. Click the **User Settings** gear icon (`⚙`) at the bottom-left.
3. Go to **App Settings** -> **Advanced** -> toggle **Developer Mode** **ON**.
4. Close Settings, right-click your own username/avatar (in the bottom-left bar or in any server), and click **Copy User ID**.
5. It will be an 18–19 digit numeric string (for example: `987654321098765432`).

---

## Part 4: Configure & Test Locally (No ngrok / No Domain Needed)

1. Copy `backend/.env.example` to `backend/.env`:
   - **Windows PowerShell:**
     ```powershell
     Copy-Item "backend\.env.example" "backend\.env"
     ```
   - **macOS / Linux:**
     ```bash
     cp backend/.env.example backend/.env
     ```
2. Open `backend/.env` and fill in your values:
   ```env
   DISCORD_BOT_TOKEN=paste_your_bot_token_here
   DISCORD_USER_ID=paste_your_numeric_user_id_here
   REMINDER_POLL_INTERVAL_MS=60000
   REMINDER_TOLERANCE_MINUTES=2
   REMINDER_TIMEZONE=Asia/Ho_Chi_Minh
   ```

   *(Note: If you previously had `DISCORD_WEBHOOK_URL` in `backend/.env`, replace it with `DISCORD_BOT_TOKEN` and `DISCORD_USER_ID`.)*

3. Start both backend and frontend from the project root (`Calender_App`):
   ```powershell
   npm run dev
   ```
   *(If PowerShell blocks `npm.ps1`, use `npm.cmd run dev`.)*

4. **Test Bot DM Connection Immediately** via `POST /api/reminders/test`:
   - **PowerShell (uses `DISCORD_USER_ID` from `.env`):**
     ```powershell
     Invoke-RestMethod -Method Post -Uri "http://localhost:4000/api/reminders/test"
     ```
   - **PowerShell (override target `userId` for testing another user):**
     ```powershell
     Invoke-RestMethod -Method Post -Uri "http://localhost:4000/api/reminders/test" -ContentType "application/json" -Body '{"userId":"YOUR_USER_ID"}'
     ```
   - **curl:**
     ```bash
     curl -X POST http://localhost:4000/api/reminders/test
     ```
   - **Expected response (HTTP `200`):**
     ```json
     {
       "status": "sent",
       "message": "Đã gửi tin nhắn DM kiểm tra tới Discord thành công!"
     }
     ```
   - Check your Discord **Direct Messages** — you should immediately receive:
     > ✅ Kết nối nhắc lịch DM từ Calendar & Event Tracker thành công!

5. **Test a Real Scheduled Reminder End-to-End:**
   - Open `http://localhost:5173`, click **"+ Tạo sự kiện"**.
   - Create an event starting **6 minutes from now**, with a **`5 phút`** reminder.
   - Wait ~1 minute (or manually trigger `POST http://localhost:4000/api/reminders/check`).
   - Your bot will DM you a rich Discord Embed with the event title, Vietnam time, lead time (`Còn 5 phút nữa`), calendar name, location, description, and color bar, and the in-app Notification Bell will update within 30 seconds.

> **Local Limitation:** When running locally, reminders are only sent while your PC is awake and the backend (`npm run dev`) is running. For 24/7 reminders while your PC is off, deploy the backend using **Part 5** below.

---

## Part 5: Deploy the Bot & Backend 24/7 to the Cloud

Because the Discord Bot runs inside the Express backend via REST API v10 (no WebSocket), deploying the backend **is** deploying the bot.

### Environment Variables Required on Any Cloud Host

| Variable | Required | Recommended Value |
| :--- | :---: | :--- |
| `DISCORD_BOT_TOKEN` | Yes | Your bot token from Discord Developer Portal |
| `DISCORD_USER_ID` | Yes | Your numeric Discord User ID |
| `PORT` | Auto | Usually injected automatically by the host (defaults to `4000`) |
| `REMINDER_POLL_INTERVAL_MS` | No | `60000` (1 minute) |
| `REMINDER_TOLERANCE_MINUTES` | No | `2` (use `3` if using an external 2-minute cron) |
| `REMINDER_TIMEZONE` | No | `Asia/Ho_Chi_Minh` |

> Existing platform environment variables always take precedence over `.env` files (`loadEnv()` never overwrites `process.env`).

---

### Option A: Deploy on Render (Easy Cloud Hosting)

1. Push your repository to **GitHub** (verify `backend/.env` is **not** committed).
2. Log in to <https://render.com> -> click **New +** -> **Web Service** -> connect your repository.
3. Configure the service:
   - **Runtime:** `Node` (Node `>= 20`, e.g., set `NODE_VERSION=20` in Environment if needed)
   - **Root Directory:** *(leave blank / repo root)*
   - **Build Command:**
     ```bash
     npm ci && npm --workspace=backend run build
     ```
   - **Start Command:**
     ```bash
     node backend/dist/src/server.js
     ```
4. Add Environment Variables under **Environment**:
   - `DISCORD_BOT_TOKEN`
   - `DISCORD_USER_ID`
   - `REMINDER_TIMEZONE=Asia/Ho_Chi_Minh`
   - `REMINDER_TOLERANCE_MINUTES=3`
5. **Persistent Data (`db.json`) — Important!**
   - Render's default filesystem resets on every restart/redeploy.
   - If you use a paid Render plan with **Persistent Disk**, mount a disk at `/opt/render/project/src/backend/src/data` (or copy initial `db.json` there on first boot) so created events and reminder dedupe logs persist.
6. Click **Create Web Service** and wait for deployment to finish.
7. Verify your deployed bot:
   ```bash
   curl -X POST https://<your-render-service>.onrender.com/api/reminders/test
   ```

#### Keeping Reminders Running on Sleeping Free-Tier Hosts (External Cron)

On **Render Free Tier**, the server sleeps after ~15 minutes of inactivity, pausing `setInterval`. Trigger `POST /api/reminders/check` every 1–2 minutes using an external cron so Render wakes up and dispatches due DMs:

**Method 1 — cron-job.org (Recommended, Free, 1-minute resolution):**
1. Sign up at <https://cron-job.org> -> click **Create Cronjob**.
2. **URL:** `https://<your-backend-domain>/api/reminders/check`
3. **Request Method:** `POST` (under *Advanced* tab)
4. **Schedule:** Every **1 minute** (`* * * * *`) or **2 minutes** (`*/2 * * * *`).
5. Click **Create**.

**Method 2 — GitHub Actions Scheduled Cron (Free, ~5-minute minimum interval):**
Create `.github/workflows/reminder-cron.yml` in your repo (if using 5-min cron, set `REMINDER_TOLERANCE_MINUTES=6` on your server):

```yaml
name: Trigger Calendar Discord Reminders
on:
  schedule:
    - cron: '*/5 * * * *'
  workflow_dispatch:

jobs:
  check-reminders:
    runs-on: ubuntu-latest
    steps:
      - name: Call reminder check endpoint
        run: |
          curl -f -X POST "${{ secrets.BACKEND_BASE_URL }}/api/reminders/check"
```

---

### Option B: Deploy on Railway / Fly.io / Linux VPS (Always-On, No Sleeping)

Because these hosts stay awake 24/7, the built-in `startReminderScheduler()` loop runs continuously without needing an external cron.

#### On a Linux VPS (Ubuntu/Debian + Node 20 + PM2)

1. Install Node.js 20+ and PM2:
   ```bash
   npm install -g pm2
   ```
2. Clone the repo, install dependencies, and build:
   ```bash
   git clone <your-repo-url>
   cd Calender_App
   npm ci
   npm run build
   ```
3. Create `backend/.env` with your `DISCORD_BOT_TOKEN` and `DISCORD_USER_ID`.
4. Start the backend with PM2 so it auto-restarts on reboot/crash:
   ```bash
   pm2 start backend/dist/src/server.js --name calendar-backend
   pm2 save
   pm2 startup
   ```
5. Check logs and test:
   ```bash
   pm2 logs calendar-backend
   curl -X POST http://localhost:4000/api/reminders/test
   ```

*(If you also deploy the frontend separately on Vercel/Netlify/Render Static Site, remember to update `API_BASE_URL` in `frontend/src/api/calendarApi.ts` to point to your deployed backend URL.)*

---

## Part 6: Troubleshooting

| Error / Symptom | Likely Cause | How to Fix |
| :--- | :--- | :--- |
| `POST /api/reminders/test` returns **HTTP `400`** (`skipped`) | `DISCORD_BOT_TOKEN` or `DISCORD_USER_ID` is empty or missing. | Check `backend/.env` (or host Env Vars), ensure both values are set with no typos, and **restart** the backend. |
| `POST /api/reminders/test` returns **HTTP `502`** with **HTTP `401`** | Invalid or revoked `DISCORD_BOT_TOKEN`. | Go to Discord Developer Portal -> Bot -> **Reset Token**, copy the new token, update `.env`, and restart. |
| `POST /api/reminders/test` returns **HTTP `502`** with **HTTP `403`** | Bot does not share a server with the user, OR the user disabled DMs from server members, OR `DISCORD_USER_ID` is wrong. | Invite the bot to a server you are in (Part 2), enable Server Privacy -> **Direct Messages**, and re-verify your `DISCORD_USER_ID` (Part 3). |
| `POST /api/reminders/test` returns **HTTP `502`** with **HTTP `429`** | Discord rate limit reached. | Wait a few seconds and avoid calling `/test` rapidly in a loop. |
| `POST /api/reminders/test` returns **HTTP `502`** (`TimeoutError`) | Network/firewall blocked `discord.com` or took >5s. | Verify outbound HTTPS access to `https://discord.com/api/v10`. |
| Bot shows **Offline** in Discord server | Expected behavior! | REST-only bots do not connect to Discord's WebSocket Gateway, so they appear Offline while still delivering DMs normally. |
| Reminder arrived in-app, not on Discord | Token/ID was missing or Discord returned `403`/`500` during that tick. | Fix the token/DM permission; if still within `REMINDER_TOLERANCE_MINUTES`, the next tick automatically retries Discord without duplicating the in-app notification. |
| Reminder didn't fire at all | Reminder time already passed by more than `REMINDER_TOLERANCE_MINUTES` (missed window policy), or server was stopped/asleep. | Create a future event so `remindAt` falls within `0..REMINDER_TOLERANCE_MINUTES` before `now`, or set up external cron on sleeping hosts. |
