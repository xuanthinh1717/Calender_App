import { format } from 'date-fns';
import { CalendarDisplayEvent, Event, RecurrenceFrequency } from '../types/models';

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_PREFIX_REGEX = /^(\d{4})-(\d{2})-(\d{2})/;
const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;

function assertValidDateParts(year: number, month: number, day: number): void {
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== day
  ) {
    throw new Error(`Invalid calendar date: ${year}-${month}-${day}`);
  }
}

function parseDateOnlyToUtcDate(dateStr: string): Date {
  const normalized = formatDateOnly(dateStr);
  const match = DATE_ONLY_REGEX.exec(normalized);
  if (!match) {
    throw new Error(`Invalid date-only string: ${dateStr}`);
  }
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

function formatUtcDateOnly(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDaysToDateOnly(dateStr: string, deltaDays: number): string {
  const base = parseDateOnlyToUtcDate(dateStr);
  const shifted = new Date(base.getTime() + deltaDays * MS_PER_DAY);
  return formatUtcDateOnly(shifted);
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

  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(baseDay, lastDayOfTargetMonth);

  return new Date(
    Date.UTC(targetYear, targetMonth, clampedDay, hours, minutes, seconds, ms)
  );
}

export function formatDateOnly(input: Date | string): string {
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) {
      throw new Error('Invalid Date object');
    }
    return format(input, 'yyyy-MM-dd');
  }

  if (typeof input !== 'string' || input.trim() === '') {
    throw new Error('Date input cannot be empty');
  }

  const trimmed = input.trim();
  const exactMatch = DATE_ONLY_REGEX.exec(trimmed);
  if (exactMatch) {
    assertValidDateParts(Number(exactMatch[1]), Number(exactMatch[2]), Number(exactMatch[3]));
    return trimmed;
  }

  const prefixMatch = DATE_PREFIX_REGEX.exec(trimmed);
  if (prefixMatch) {
    assertValidDateParts(Number(prefixMatch[1]), Number(prefixMatch[2]), Number(prefixMatch[3]));
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid date string: ${input}`);
  }

  return format(parsed, 'yyyy-MM-dd');
}

export function formatToIsoUtc(input: Date | string): string {
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) {
      throw new Error('Invalid Date object');
    }
    return input.toISOString();
  }

  if (typeof input !== 'string' || input.trim() === '') {
    throw new Error('Datetime input cannot be empty');
  }

  const trimmed = input.trim();
  const prefixMatch = DATE_PREFIX_REGEX.exec(trimmed);
  if (prefixMatch) {
    assertValidDateParts(Number(prefixMatch[1]), Number(prefixMatch[2]), Number(prefixMatch[3]));
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid datetime string: ${input}`);
  }

  return parsed.toISOString();
}

export function toFormInputValue(value: string, isAllDay: boolean): string {
  if (!value || value.trim() === '') {
    return '';
  }

  if (isAllDay) {
    return formatDateOnly(value);
  }

  const iso = formatToIsoUtc(value);
  const parsed = new Date(iso);
  return format(parsed, "yyyy-MM-dd'T'HH:mm");
}

export function fromFormInputValue(value: string, isAllDay: boolean): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error('Form input time value cannot be empty');
  }

  if (isAllDay) {
    return formatDateOnly(value);
  }

  return formatToIsoUtc(value);
}

export function calculateEventDurationMinutes(
  startTime: string,
  endTime: string,
  isAllDay: boolean
): number {
  if (isAllDay) {
    const startUtc = parseDateOnlyToUtcDate(startTime);
    const endUtc = parseDateOnlyToUtcDate(endTime);
    const inclusiveDays = Math.round((endUtc.getTime() - startUtc.getTime()) / MS_PER_DAY) + 1;
    return Math.max(0, inclusiveDays * 1440);
  }

  const startIso = formatToIsoUtc(startTime);
  const endIso = formatToIsoUtc(endTime);
  const diffMinutes = Math.round(
    (new Date(endIso).getTime() - new Date(startIso).getTime()) / MS_PER_MINUTE
  );
  return Math.max(0, diffMinutes);
}

function buildDisplayEvent(
  event: Event,
  start: string,
  end: string,
  occurrenceIndex: number
): CalendarDisplayEvent {
  return {
    id: occurrenceIndex === 0 ? event.id : `${event.id}__rec_${occurrenceIndex}`,
    sourceEventId: event.id,
    title: event.title,
    start,
    end,
    allDay: event.isAllDay,
    backgroundColor: event.color,
    borderColor: event.color,
    extendedProps: {
      originalEvent: event,
      isRecurringInstance: occurrenceIndex > 0
    }
  };
}

export function expandRecurringEvent(
  event: Event,
  maxOccurrences = 52
): CalendarDisplayEvent[] {
  if (!event.recurrence) {
    return [buildDisplayEvent(event, event.startTime, event.endTime, 0)];
  }

  const { frequency, count, endDate } = event.recurrence;
  const maxCount =
    count !== undefined ? Math.max(1, Math.min(count, maxOccurrences)) : maxOccurrences;
  const normalizedEndDate =
    endDate && endDate.trim() !== '' ? formatDateOnly(endDate) : undefined;

  const instances: CalendarDisplayEvent[] = [];

  if (event.isAllDay) {
    const baseStart = parseDateOnlyToUtcDate(event.startTime);
    const baseEnd = parseDateOnlyToUtcDate(event.endTime);
    const spanMs = Math.max(0, baseEnd.getTime() - baseStart.getTime());

    for (let step = 0; instances.length < maxCount; step += 1) {
      const occStartDate = shiftUtcDateByFrequency(baseStart, frequency, step);
      const occStartStr = formatUtcDateOnly(occStartDate);

      if (normalizedEndDate && occStartStr > normalizedEndDate) {
        break;
      }

      const occEndStr = formatUtcDateOnly(new Date(occStartDate.getTime() + spanMs));
      instances.push(buildDisplayEvent(event, occStartStr, occEndStr, step));
    }

    return instances;
  }

  const baseStart = new Date(formatToIsoUtc(event.startTime));
  const baseEnd = new Date(formatToIsoUtc(event.endTime));
  const durationMs = Math.max(0, baseEnd.getTime() - baseStart.getTime());

  for (let step = 0; instances.length < maxCount; step += 1) {
    const occStartDate = shiftUtcDateByFrequency(baseStart, frequency, step);
    const occStartIso = occStartDate.toISOString();
    const occStartDateOnly = occStartIso.slice(0, 10);

    if (normalizedEndDate && occStartDateOnly > normalizedEndDate) {
      break;
    }

    const occEndIso = new Date(occStartDate.getTime() + durationMs).toISOString();
    instances.push(buildDisplayEvent(event, occStartIso, occEndIso, step));
  }

  return instances;
}

export interface EventFilterOptions {
  visibleCalendarIds?: Set<string>;
  searchQuery?: string;
  category?: string;
}

export function filterEvents(
  events: Event[],
  options: EventFilterOptions
): Event[] {
  let result = events;

  if (options.visibleCalendarIds) {
    const visibleIds = options.visibleCalendarIds;
    result = result.filter((event) => visibleIds.has(event.calendarId));
  }

  if (options.category && options.category.trim() !== '') {
    const normalizedCategory = options.category.trim().toLowerCase();
    if (normalizedCategory !== 'all') {
      result = result.filter(
        (event) => event.category.toLowerCase() === normalizedCategory
      );
    }
  }

  if (options.searchQuery && options.searchQuery.trim() !== '') {
    const keyword = options.searchQuery.trim().toLowerCase();
    result = result.filter(
      (event) =>
        event.title.toLowerCase().includes(keyword) ||
        event.description.toLowerCase().includes(keyword) ||
        event.location.toLowerCase().includes(keyword)
    );
  }

  return result;
}

export interface DueReminderItem {
  event: Event;
  reminderMinute: number;
  minutesUntilStart: number;
  message: string;
}

export function getDueReminders(
  events: Event[],
  now: Date,
  toleranceMinutes = 1
): DueReminderItem[] {
  const dueItems: DueReminderItem[] = [];
  const nowMs = now.getTime();

  for (const event of events) {
    if (!Array.isArray(event.reminderMinutes) || event.reminderMinutes.length === 0) {
      continue;
    }

    let startMs: number;
    try {
      startMs = event.isAllDay
        ? parseDateOnlyToUtcDate(event.startTime).getTime()
        : new Date(formatToIsoUtc(event.startTime)).getTime();
    } catch {
      continue;
    }

    const minutesUntilStart = (startMs - nowMs) / MS_PER_MINUTE;
    if (minutesUntilStart < -toleranceMinutes) {
      continue;
    }

    for (const reminderMinute of event.reminderMinutes) {
      if (Math.abs(minutesUntilStart - reminderMinute) <= toleranceMinutes) {
        dueItems.push({
          event,
          reminderMinute,
          minutesUntilStart: Math.round(minutesUntilStart),
          message: `Nhắc lịch: ${event.title} sẽ diễn ra sau ${reminderMinute} phút`
        });
      }
    }
  }

  return dueItems;
}
