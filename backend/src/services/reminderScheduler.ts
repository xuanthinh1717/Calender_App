import fs from 'fs';
import { generateId, getDbFilePath, readDb, writeDb } from '../data/storage';
import {
  DatabaseSchema,
  Event,
  Notification,
  RecurrenceFrequency
} from '../types/models';
import { sendDiscordReminder } from './notifierService';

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

interface OccurrenceCandidate {
  occurrenceStart: string;
  occurrenceStartMs: number;
}

const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;
const DEFAULT_POLL_INTERVAL_MS = 60_000;
const DEFAULT_TOLERANCE_MINUTES = 2;
const DEFAULT_MAX_OCCURRENCES = 365;
const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

let isChecking = false;
let schedulerTimer: ReturnType<typeof setInterval> | null = null;

function readDbWithReminderState(): DatabaseSchema {
  const base = readDb();
  const dbPath = getDbFilePath();

  let sentInAppReminders: string[] = [];
  let sentDiscordReminders: string[] = [];

  if (fs.existsSync(dbPath)) {
    try {
      const raw = JSON.parse(fs.readFileSync(dbPath, 'utf-8')) as Partial<DatabaseSchema>;
      if (Array.isArray(raw.sentInAppReminders)) {
        sentInAppReminders = raw.sentInAppReminders.filter(
          (item): item is string => typeof item === 'string'
        );
      }
      if (Array.isArray(raw.sentDiscordReminders)) {
        sentDiscordReminders = raw.sentDiscordReminders.filter(
          (item): item is string => typeof item === 'string'
        );
      }
    } catch {
      // Fallback to empty tracking arrays if raw read fails
    }
  }

  return {
    ...base,
    sentInAppReminders,
    sentDiscordReminders
  };
}

function parseDateOnlyToUtcMidnight(dateStr: string): Date | null {
  const match = DATE_ONLY_REGEX.exec(dateStr.trim());
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== day
  ) {
    return null;
  }
  return utc;
}

function formatUtcDateOnly(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function shiftUtcDateByFrequency(
  baseDate: Date,
  frequency: RecurrenceFrequency,
  step: number
): Date {
  if (step === 0) {
    return new Date(baseDate.getTime());
  }
  if (frequency === 'DAILY') {
    return new Date(baseDate.getTime() + step * MS_PER_DAY);
  }
  if (frequency === 'WEEKLY') {
    return new Date(baseDate.getTime() + step * 7 * MS_PER_DAY);
  }

  const baseYear = baseDate.getUTCFullYear();
  const baseMonth = baseDate.getUTCMonth();
  const baseDay = baseDate.getUTCDate();
  const hours = baseDate.getUTCHours();
  const minutes = baseDate.getUTCMinutes();
  const seconds = baseDate.getUTCSeconds();
  const ms = baseDate.getUTCMilliseconds();

  let targetYear = baseYear;
  let targetMonth = baseMonth;

  if (frequency === 'MONTHLY') {
    const totalMonths = baseMonth + step;
    targetYear = baseYear + Math.floor(totalMonths / 12);
    targetMonth = ((totalMonths % 12) + 12) % 12;
  } else {
    targetYear = baseYear + step;
  }

  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(baseDay, lastDay);

  return new Date(
    Date.UTC(targetYear, targetMonth, clampedDay, hours, minutes, seconds, ms)
  );
}

// All-day events are anchored at 08:00:00+07:00 (01:00:00.000Z) on their date.
function allDayDateToAnchorMs(dateStr: string): number | null {
  const utcMidnight = parseDateOnlyToUtcMidnight(dateStr);
  if (!utcMidnight) {
    return null;
  }
  return utcMidnight.getTime() + 60 * MS_PER_MINUTE;
}

export function generateEventOccurrences(
  event: Event,
  maxOccurrences = DEFAULT_MAX_OCCURRENCES
): OccurrenceCandidate[] {
  const recurrence = event.recurrence;
  const maxCount =
    recurrence?.count !== undefined
      ? Math.max(1, Math.min(recurrence.count, maxOccurrences))
      : recurrence
        ? maxOccurrences
        : 1;
  const endDateLimit =
    recurrence?.endDate && recurrence.endDate.trim() !== ''
      ? recurrence.endDate.trim().slice(0, 10)
      : undefined;

  const occurrences: OccurrenceCandidate[] = [];

  if (event.isAllDay) {
    const baseUtc = parseDateOnlyToUtcMidnight(event.startTime);
    if (!baseUtc) {
      return [];
    }

    for (let step = 0; occurrences.length < maxCount; step += 1) {
      const shifted = recurrence
        ? shiftUtcDateByFrequency(baseUtc, recurrence.frequency, step)
        : baseUtc;
      const dateStr = formatUtcDateOnly(shifted);

      if (endDateLimit && dateStr > endDateLimit) {
        break;
      }

      const anchorMs = allDayDateToAnchorMs(dateStr);
      if (anchorMs !== null) {
        occurrences.push({ occurrenceStart: dateStr, occurrenceStartMs: anchorMs });
      }

      if (!recurrence) {
        break;
      }
    }

    return occurrences;
  }

  const baseDate = new Date(event.startTime);
  if (Number.isNaN(baseDate.getTime())) {
    return [];
  }

  for (let step = 0; occurrences.length < maxCount; step += 1) {
    const shifted = recurrence
      ? shiftUtcDateByFrequency(baseDate, recurrence.frequency, step)
      : baseDate;
    const iso = shifted.toISOString();
    const dateOnly = iso.slice(0, 10);

    if (endDateLimit && dateOnly > endDateLimit) {
      break;
    }

    occurrences.push({ occurrenceStart: iso, occurrenceStartMs: shifted.getTime() });

    if (!recurrence) {
      break;
    }
  }

  return occurrences;
}

function resolveToleranceMinutes(override?: number): number {
  if (override !== undefined && Number.isFinite(override) && override >= 0) {
    return override;
  }
  const envVal = Number(process.env.REMINDER_TOLERANCE_MINUTES);
  if (Number.isFinite(envVal) && envVal >= 0 && process.env.REMINDER_TOLERANCE_MINUTES?.trim()) {
    return envVal;
  }
  return DEFAULT_TOLERANCE_MINUTES;
}

function resolvePollIntervalMs(override?: number): number {
  if (override !== undefined && Number.isFinite(override) && override > 0) {
    return override;
  }
  const envVal = Number(process.env.REMINDER_POLL_INTERVAL_MS);
  if (Number.isFinite(envVal) && envVal > 0) {
    return envVal;
  }
  return DEFAULT_POLL_INTERVAL_MS;
}

export async function checkAndDispatchReminders(
  now: Date = new Date(),
  toleranceMinutesOverride?: number
): Promise<ReminderCheckSummary> {
  const summary: ReminderCheckSummary = {
    checkedAt: now.toISOString(),
    matched: 0,
    inAppCreated: 0,
    discord: {
      sent: 0,
      skipped: 0,
      failed: 0
    }
  };

  if (isChecking) {
    return summary;
  }

  isChecking = true;

  try {
    const snapshot = readDbWithReminderState();
    const calendarNameById = new Map<string, string>(
      snapshot.calendars.map((cal) => [cal.id, cal.name])
    );

    const sentInAppSet = new Set<string>(snapshot.sentInAppReminders ?? []);
    const sentDiscordSet = new Set<string>(snapshot.sentDiscordReminders ?? []);
    const newlyCreatedNotifications: Notification[] = [];
    const newlySentInAppKeys: string[] = [];
    const newlySentDiscordKeys: string[] = [];

    const nowMs = now.getTime();
    const toleranceMs = resolveToleranceMinutes(toleranceMinutesOverride) * MS_PER_MINUTE;

    for (const event of snapshot.events) {
      if (!Array.isArray(event.reminderMinutes) || event.reminderMinutes.length === 0) {
        continue;
      }

      const occurrences = generateEventOccurrences(event);

      for (const occurrence of occurrences) {
        for (const minutesBefore of event.reminderMinutes) {
          if (typeof minutesBefore !== 'number' || !Number.isFinite(minutesBefore) || minutesBefore < 0) {
            continue;
          }

          const remindAtMs = occurrence.occurrenceStartMs - minutesBefore * MS_PER_MINUTE;
          const elapsedSinceRemindAt = nowMs - remindAtMs;

          if (elapsedSinceRemindAt < 0 || elapsedSinceRemindAt > toleranceMs) {
            continue;
          }

          summary.matched += 1;
          const dedupeKey = `${event.id}::${occurrence.occurrenceStart}::${minutesBefore}`;

          // 1. In-app notification deduplication layer
          if (!sentInAppSet.has(dedupeKey)) {
            const message =
              minutesBefore > 0
                ? `Nhắc lịch: ${event.title} sẽ diễn ra sau ${minutesBefore} phút`
                : `Nhắc lịch: ${event.title} đang diễn ra`;

            newlyCreatedNotifications.push({
              id: generateId('notif'),
              type: 'REMINDER',
              message,
              eventId: event.id,
              isRead: false,
              createdAt: now.toISOString()
            });
            sentInAppSet.add(dedupeKey);
            newlySentInAppKeys.push(dedupeKey);
            summary.inAppCreated += 1;
          }

          // 2. Discord webhook delivery deduplication layer
          if (!sentDiscordSet.has(dedupeKey)) {
            const result = await sendDiscordReminder({
              event,
              occurrenceStart: occurrence.occurrenceStart,
              minutesBefore,
              calendarName: calendarNameById.get(event.calendarId)
            });

            if (result.status === 'sent') {
              sentDiscordSet.add(dedupeKey);
              newlySentDiscordKeys.push(dedupeKey);
              summary.discord.sent += 1;
            } else if (result.status === 'skipped') {
              summary.discord.skipped += 1;
            } else {
              summary.discord.failed += 1;
            }
          }
        }
      }
    }

    const hasChanges =
      newlyCreatedNotifications.length > 0 ||
      newlySentInAppKeys.length > 0 ||
      newlySentDiscordKeys.length > 0;

    if (hasChanges) {
      // Re-read latest db state before persisting to avoid clobbering concurrent mutations
      const latestDb = readDbWithReminderState();
      const mergedInApp = new Set<string>(latestDb.sentInAppReminders ?? []);
      const mergedDiscord = new Set<string>(latestDb.sentDiscordReminders ?? []);

      for (const key of newlySentInAppKeys) {
        mergedInApp.add(key);
      }
      for (const key of newlySentDiscordKeys) {
        mergedDiscord.add(key);
      }

      latestDb.notifications.push(...newlyCreatedNotifications);
      latestDb.sentInAppReminders = Array.from(mergedInApp);
      latestDb.sentDiscordReminders = Array.from(mergedDiscord);

      writeDb(latestDb);
    }

    return summary;
  } finally {
    isChecking = false;
  }
}

export function startReminderScheduler(intervalMs?: number): void {
  if (schedulerTimer !== null) {
    return;
  }

  const effectiveInterval = resolvePollIntervalMs(intervalMs);
  schedulerTimer = setInterval(() => {
    void checkAndDispatchReminders();
  }, effectiveInterval);
}

export function stopReminderScheduler(): void {
  if (schedulerTimer !== null) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}
