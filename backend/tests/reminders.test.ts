import fs from 'fs';
import path from 'path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import app from '../src/app';
import { resetDbFilePath, setDbFilePath } from '../src/data/storage';
import {
  clearDmChannelCache,
  formatReminderTime,
  sendDiscordDm
} from '../src/services/notifierService';
import { checkAndDispatchReminders } from '../src/services/reminderScheduler';
import { DatabaseSchema } from '../src/types/models';
import { loadEnv } from '../src/utils/env';

const ORIGINAL_DB_PATH = path.join(__dirname, '../src/data/db.json');
const TEMP_DB_PATH = path.join(__dirname, '../src/data/db.reminders.test.tmp.json');
const TEMP_ENV_PATH = path.join(__dirname, '../src/data/.env.test.tmp');
const MOCK_BOT_TOKEN = 'mock-discord-bot-token-secret';
const MOCK_USER_ID = '987654321098765432';
const OPEN_DM_URL = 'https://discord.com/api/v10/users/@me/channels';
const SEND_MSG_URL = 'https://discord.com/api/v10/channels/dm-1/messages';

function readTempDbRaw(): DatabaseSchema {
  return JSON.parse(fs.readFileSync(TEMP_DB_PATH, 'utf-8')) as DatabaseSchema;
}

function createOkResponse(jsonPayload: unknown) {
  return {
    ok: true,
    status: 200,
    json: async () => jsonPayload,
    text: async () => JSON.stringify(jsonPayload)
  };
}

function createErrorResponse(status: number, bodyText: string) {
  return {
    ok: false,
    status,
    json: async () => ({ message: bodyText }),
    text: async () => bodyText
  };
}

describe('Backend Reminder Scheduler & Discord Bot DM Tests', () => {
  const originalEnv = { ...process.env };
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fs.copyFileSync(ORIGINAL_DB_PATH, TEMP_DB_PATH);
    setDbFilePath(TEMP_DB_PATH);
    clearDmChannelCache();

    process.env.DISCORD_BOT_TOKEN = MOCK_BOT_TOKEN;
    process.env.DISCORD_USER_ID = MOCK_USER_ID;
    process.env.REMINDER_TOLERANCE_MINUTES = '2';
    process.env.REMINDER_TIMEZONE = 'Asia/Ho_Chi_Minh';

    fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url === OPEN_DM_URL) {
        return createOkResponse({ id: 'dm-1' });
      }
      if (url === SEND_MSG_URL) {
        return createOkResponse({ id: 'msg-1' });
      }
      return createErrorResponse(404, 'Not Found');
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    clearDmChannelCache();
    resetDbFilePath();

    if (fs.existsSync(TEMP_DB_PATH)) {
      fs.unlinkSync(TEMP_DB_PATH);
    }
    if (fs.existsSync(TEMP_ENV_PATH)) {
      fs.unlinkSync(TEMP_ENV_PATH);
    }

    for (const key of Object.keys(process.env)) {
      if (!(key in originalEnv)) {
        delete process.env[key];
      }
    }
    Object.assign(process.env, originalEnv);
  });

  it('dispatches a due timed event via Bot DM (open channel + send message) with Authorization header and dedupe keys', async () => {
    // evt-2 starts at 2026-11-05T07:00:00.000Z with reminderMinutes: [15, 60]
    const now = new Date('2026-11-05T06:45:30.000Z');
    const beforeCount = readTempDbRaw().notifications.length;

    const summary = await checkAndDispatchReminders(now);

    expect(summary.matched).toBe(1);
    expect(summary.inAppCreated).toBe(1);
    expect(summary.discord).toEqual({ sent: 1, skipped: 0, failed: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Step 1: open DM channel
    expect(fetchMock.mock.calls[0][0]).toBe(OPEN_DM_URL);
    const openInit = fetchMock.mock.calls[0][1] as RequestInit;
    expect((openInit.headers as Record<string, string>).Authorization).toBe(
      `Bot ${MOCK_BOT_TOKEN}`
    );
    expect(openInit.body).toBe(JSON.stringify({ recipient_id: MOCK_USER_ID }));

    // Step 2: send message to dm-1
    expect(fetchMock.mock.calls[1][0]).toBe(SEND_MSG_URL);
    const msgInit = fetchMock.mock.calls[1][1] as RequestInit;
    expect((msgInit.headers as Record<string, string>).Authorization).toBe(
      `Bot ${MOCK_BOT_TOKEN}`
    );

    const dbAfter = readTempDbRaw();
    expect(dbAfter.notifications.length).toBe(beforeCount + 1);
    const expectedKey = 'evt-2::2026-11-05T07:00:00.000Z::15';
    expect(dbAfter.sentInAppReminders).toContain(expectedKey);
    expect(dbAfter.sentDiscordReminders).toContain(expectedKey);
  });

  it('caches DM channel ID so consecutive sends call users/@me/channels once and messages twice', async () => {
    const first = await sendDiscordDm({ content: 'Reminder #1' });
    const second = await sendDiscordDm({ content: 'Reminder #2' });

    expect(first.status).toBe('sent');
    expect(second.status).toBe('sent');

    const openCalls = fetchMock.mock.calls.filter((call) => call[0] === OPEN_DM_URL);
    const msgCalls = fetchMock.mock.calls.filter((call) => call[0] === SEND_MSG_URL);
    expect(openCalls).toHaveLength(1);
    expect(msgCalls).toHaveLength(2);
  });

  it('dispatches a due all-day event anchored at 08:00:00+07:00 (01:00:00.000Z)', async () => {
    // evt-3 is all-day on 2026-11-06 with reminderMinutes: [1440]
    // Anchor = 2026-11-06T01:00:00.000Z, remindAt = 2026-11-05T01:00:00.000Z
    const now = new Date('2026-11-05T01:01:00.000Z');
    const summary = await checkAndDispatchReminders(now);

    expect(summary.matched).toBe(1);
    expect(summary.inAppCreated).toBe(1);
    expect(summary.discord.sent).toBe(1);

    const dbAfter = readTempDbRaw();
    expect(dbAfter.sentInAppReminders).toContain('evt-3::2026-11-06::1440');
    expect(dbAfter.sentDiscordReminders).toContain('evt-3::2026-11-06::1440');
  });

  it('detects and dispatches 2nd+ occurrence of a recurring event', async () => {
    // evt-1 starts at 2026-11-04T02:00:00.000Z, WEEKLY count: 8, reminderMinutes: [10, 30]
    // 2nd occurrence = 2026-11-11T02:00:00.000Z -> 10m reminder at 2026-11-11T01:50:00.000Z
    const now = new Date('2026-11-11T01:50:45.000Z');
    const summary = await checkAndDispatchReminders(now);

    expect(summary.matched).toBe(1);
    expect(summary.inAppCreated).toBe(1);
    expect(summary.discord.sent).toBe(1);

    const dbAfter = readTempDbRaw();
    const expectedKey = 'evt-1::2026-11-11T02:00:00.000Z::10';
    expect(dbAfter.sentInAppReminders).toContain(expectedKey);
    expect(dbAfter.sentDiscordReminders).toContain(expectedKey);
  });

  it('is idempotent when checkAndDispatchReminders is called twice with the same timestamp', async () => {
    const now = new Date('2026-11-05T06:45:00.000Z');

    const first = await checkAndDispatchReminders(now);
    expect(first.inAppCreated).toBe(1);
    expect(first.discord.sent).toBe(1);

    const second = await checkAndDispatchReminders(now);
    expect(second.matched).toBe(1);
    expect(second.inAppCreated).toBe(0);
    expect(second.discord.sent).toBe(0);

    // Only 1 open + 1 message call total
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('skips missed reminders past REMINDER_TOLERANCE_MINUTES', async () => {
    // evt-2 15-min reminder is at 2026-11-05T06:45:00.000Z; 5 minutes late exceeds 2m tolerance
    const lateNow = new Date('2026-11-05T06:50:00.000Z');
    const summary = await checkAndDispatchReminders(lateNow);

    expect(summary.matched).toBe(0);
    expect(summary.inAppCreated).toBe(0);
    expect(summary.discord).toEqual({ sent: 0, skipped: 0, failed: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('creates in-app notification and skips Discord when DISCORD_BOT_TOKEN or DISCORD_USER_ID is missing', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    // Missing token
    delete process.env.DISCORD_BOT_TOKEN;
    const now1 = new Date('2026-11-05T06:45:00.000Z');
    const summary1 = await checkAndDispatchReminders(now1);

    expect(summary1.matched).toBe(1);
    expect(summary1.inAppCreated).toBe(1);
    expect(summary1.discord).toEqual({ sent: 0, skipped: 1, failed: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalled();

    const expectedKey = 'evt-2::2026-11-05T07:00:00.000Z::15';
    const dbAfter1 = readTempDbRaw();
    expect(dbAfter1.sentInAppReminders).toContain(expectedKey);
    expect(dbAfter1.sentDiscordReminders ?? []).not.toContain(expectedKey);

    // Restore token, remove userId -> still skipped without duplicating in-app
    process.env.DISCORD_BOT_TOKEN = MOCK_BOT_TOKEN;
    delete process.env.DISCORD_USER_ID;
    const summary2 = await checkAndDispatchReminders(now1);
    expect(summary2.inAppCreated).toBe(0);
    expect(summary2.discord).toEqual({ sent: 0, skipped: 1, failed: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('retains in-app notification, invalidates DM cache on HTTP 403, and retries Discord on 403/500 without duplicating in-app', async () => {
    let msgAttempt = 0;
    fetchMock.mockImplementation(async (url: string) => {
      if (url === OPEN_DM_URL) {
        return createOkResponse({ id: 'dm-1' });
      }
      if (url === SEND_MSG_URL) {
        msgAttempt += 1;
        if (msgAttempt === 1) {
          return createErrorResponse(403, 'Cannot send messages to this user');
        }
        if (msgAttempt === 2) {
          return createErrorResponse(500, 'Discord Internal Error');
        }
        return createOkResponse({ id: 'msg-retry-ok' });
      }
      return createErrorResponse(404, 'Not Found');
    });

    const expectedKey = 'evt-2::2026-11-05T07:00:00.000Z::15';

    // Attempt 1 -> HTTP 403 (in-app created, Discord failed, DM cache cleared)
    const first = await checkAndDispatchReminders(new Date('2026-11-05T06:45:00.000Z'));
    expect(first.inAppCreated).toBe(1);
    expect(first.discord).toEqual({ sent: 0, skipped: 0, failed: 1 });
    expect(readTempDbRaw().sentInAppReminders).toContain(expectedKey);
    expect(readTempDbRaw().sentDiscordReminders ?? []).not.toContain(expectedKey);

    // Attempt 2 -> HTTP 500 (open DM called a 2nd time because 403 cleared cache; no duplicate in-app)
    const second = await checkAndDispatchReminders(new Date('2026-11-05T06:45:30.000Z'));
    expect(second.inAppCreated).toBe(0);
    expect(second.discord).toEqual({ sent: 0, skipped: 0, failed: 1 });
    const openCallsAfterSecond = fetchMock.mock.calls.filter((c) => c[0] === OPEN_DM_URL);
    expect(openCallsAfterSecond).toHaveLength(2);

    // Attempt 3 -> HTTP 200 (cache still warm from Attempt 2; Discord succeeds)
    const third = await checkAndDispatchReminders(new Date('2026-11-05T06:46:00.000Z'));
    expect(third.inAppCreated).toBe(0);
    expect(third.discord).toEqual({ sent: 1, skipped: 0, failed: 0 });
    const openCallsAfterThird = fetchMock.mock.calls.filter((c) => c[0] === OPEN_DM_URL);
    expect(openCallsAfterThird).toHaveLength(2);
    expect(readTempDbRaw().sentDiscordReminders).toContain(expectedKey);
  });

  it('handles POST /api/reminders/check and returns ReminderCheckSummary', async () => {
    const res = await request(app).post('/api/reminders/check');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('checkedAt');
    expect(res.body).toHaveProperty('matched');
    expect(res.body).toHaveProperty('inAppCreated');
    expect(res.body).toHaveProperty('discord');
    expect(res.body.discord).toHaveProperty('sent');
    expect(res.body.discord).toHaveProperty('skipped');
    expect(res.body.discord).toHaveProperty('failed');
  });

  it('handles POST /api/reminders/test for missing env (400), Discord error (502), and success (200 with optional userId)', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    delete process.env.DISCORD_BOT_TOKEN;
    const missingRes = await request(app).post('/api/reminders/test');
    expect(missingRes.status).toBe(400);

    process.env.DISCORD_BOT_TOKEN = MOCK_BOT_TOKEN;
    const okRes = await request(app)
      .post('/api/reminders/test')
      .send({ userId: '111222333444555666' });
    expect(okRes.status).toBe(200);
    expect(okRes.body.status).toBe('sent');
    expect(fetchMock.mock.calls[0][1].body).toBe(
      JSON.stringify({ recipient_id: '111222333444555666' })
    );

    clearDmChannelCache();
    fetchMock.mockResolvedValueOnce(createErrorResponse(401, 'Unauthorized'));
    const failRes = await request(app).post('/api/reminders/test');
    expect(failRes.status).toBe(502);
    expect(failRes.body.status).toBe('failed');
  });

  it('loads .env safely without overwriting existing process.env and formats Vietnamese times', () => {
    fs.writeFileSync(
      TEMP_ENV_PATH,
      '# Comment line\nCUSTOM_BOT_VAR="hello bot"\nDISCORD_BOT_TOKEN=should-not-overwrite\n',
      'utf-8'
    );

    loadEnv(TEMP_ENV_PATH);
    expect(process.env.CUSTOM_BOT_VAR).toBe('hello bot');
    expect(process.env.DISCORD_BOT_TOKEN).toBe(MOCK_BOT_TOKEN);

    expect(() => loadEnv(path.join(__dirname, 'does-not-exist.env'))).not.toThrow();

    expect(formatReminderTime('2026-11-06', true)).toBe('Cả ngày (06/11/2026)');
    expect(formatReminderTime('2026-11-05T07:00:00.000Z', false, 'Asia/Ho_Chi_Minh')).toContain(
      '14:00'
    );
  });
});
