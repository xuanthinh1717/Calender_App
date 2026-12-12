import { describe, expect, it } from 'vitest';
import {
  addDaysToDateOnly,
  calculateEventDurationMinutes,
  expandRecurringEvent,
  filterEvents,
  formatDateOnly,
  formatToIsoUtc,
  fromFormInputValue,
  getDueReminders,
  toFormInputValue
} from '../src/utils/dateUtils';
import { Event } from '../src/types/models';

const sampleTimedEvent: Event = {
  id: 'evt-test-1',
  calendarId: 'cal-work',
  title: 'Họp nhóm kỹ thuật',
  description: 'Review code sprint 5',
  startTime: '2026-11-04T02:00:00.000Z',
  endTime: '2026-11-04T03:30:00.000Z',
  isAllDay: false,
  location: 'Phòng 201',
  color: '#3b82f6',
  category: 'Meeting',
  recurrence: null,
  reminderMinutes: [10, 30],
  updatedAt: '2026-11-04T00:00:00.000Z'
};

const sampleAllDayEvent: Event = {
  id: 'evt-test-2',
  calendarId: 'cal-personal',
  title: 'Nghỉ phép cá nhân',
  description: 'Đi du lịch cùng gia đình',
  startTime: '2026-11-10',
  endTime: '2026-11-11',
  isAllDay: true,
  location: 'Đà Nẵng',
  color: '#10b981',
  category: 'Personal',
  recurrence: null,
  reminderMinutes: [1440],
  updatedAt: '2026-11-04T00:00:00.000Z'
};

describe('Frontend Date & Calendar Utilities Unit Tests', () => {
  describe('formatDateOnly & formatToIsoUtc', () => {
    it('formats date-only string as YYYY-MM-DD', () => {
      expect(formatDateOnly('2026-11-05')).toBe('2026-11-05');
      expect(formatDateOnly(new Date('2026-11-05T08:00:00.000Z'))).toMatch(
        /^\d{4}-\d{2}-\d{2}$/
      );
    });

    it('formats datetime to strict ISO 8601 UTC', () => {
      const iso = formatToIsoUtc('2026-11-04T02:00:00.000Z');
      expect(iso).toBe('2026-11-04T02:00:00.000Z');
    });
  });

  describe('calculateEventDurationMinutes', () => {
    it('calculates duration in minutes for timed ISO events', () => {
      const minutes = calculateEventDurationMinutes(
        sampleTimedEvent.startTime,
        sampleTimedEvent.endTime,
        false
      );
      expect(minutes).toBe(90);
    });

    it('calculates duration in minutes for multi-day all-day events', () => {
      const minutes = calculateEventDurationMinutes(
        sampleAllDayEvent.startTime,
        sampleAllDayEvent.endTime,
        true
      );
      // 2 days (Nov 10 and Nov 11 inclusive) = 2880 minutes
      expect(minutes).toBe(2880);
    });
  });

  describe('expandRecurringEvent', () => {
    it('returns a single instance for non-recurring event', () => {
      const instances = expandRecurringEvent(sampleTimedEvent);
      expect(instances).toHaveLength(1);
      expect(instances[0].id).toBe('evt-test-1');
      expect(instances[0].extendedProps.isRecurringInstance).toBe(false);
    });

    it('expands WEEKLY recurring event up to specified count', () => {
      const weeklyEvent: Event = {
        ...sampleTimedEvent,
        recurrence: {
          frequency: 'WEEKLY',
          count: 4
        }
      };

      const instances = expandRecurringEvent(weeklyEvent);
      expect(instances).toHaveLength(4);
      expect(instances[0].start).toBe('2026-11-04T02:00:00.000Z');
      expect(instances[1].start).toBe('2026-11-11T02:00:00.000Z');
      expect(instances[2].start).toBe('2026-11-18T02:00:00.000Z');
      expect(instances[3].start).toBe('2026-11-25T02:00:00.000Z');
      expect(instances[1].extendedProps.isRecurringInstance).toBe(true);
    });

    it('expands DAILY recurring event until endDate', () => {
      const dailyEvent: Event = {
        ...sampleTimedEvent,
        startTime: '2026-11-04T10:00:00.000Z',
        endTime: '2026-11-04T11:00:00.000Z',
        recurrence: {
          frequency: 'DAILY',
          endDate: '2026-11-06'
        }
      };

      const instances = expandRecurringEvent(dailyEvent);
      expect(instances).toHaveLength(3); // Nov 4, Nov 5, Nov 6
    });
  });

  describe('filterEvents', () => {
    const allEvents = [sampleTimedEvent, sampleAllDayEvent];

    it('filters by visibleCalendarIds', () => {
      const visible = new Set(['cal-work']);
      const result = filterEvents(allEvents, { visibleCalendarIds: visible });
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('evt-test-1');
    });

    it('filters by searchQuery across title, description, and location', () => {
      const byLocation = filterEvents(allEvents, { searchQuery: 'Đà Nẵng' });
      expect(byLocation).toHaveLength(1);
      expect(byLocation[0].id).toBe('evt-test-2');

      const byTitle = filterEvents(allEvents, { searchQuery: 'kỹ thuật' });
      expect(byTitle).toHaveLength(1);
      expect(byTitle[0].id).toBe('evt-test-1');
    });

    it('filters by category', () => {
      const result = filterEvents(allEvents, { category: 'Personal' });
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('evt-test-2');
    });
  });

  describe('getDueReminders', () => {
    it('detects due reminders when current time matches reminderMinutes before startTime', () => {
      // sampleTimedEvent starts at 2026-11-04T02:00:00.000Z and has reminderMinutes: [10, 30]
      const tenMinutesBefore = new Date('2026-11-04T01:50:00.000Z');
      const due = getDueReminders([sampleTimedEvent], tenMinutesBefore, 1);

      expect(due).toHaveLength(1);
      expect(due[0].reminderMinute).toBe(10);
      expect(due[0].event.id).toBe('evt-test-1');
      expect(due[0].message).toContain('10 phút');
    });
  });

  describe('Additional Edge-Case Tests', () => {
    it('throws on invalid date/time inputs for formatDateOnly and formatToIsoUtc', () => {
      expect(() => formatDateOnly('')).toThrow();
      expect(() => formatDateOnly('not-a-date')).toThrow();
      expect(() => formatDateOnly('2026-02-30')).toThrow();
      expect(() => formatDateOnly(new Date('invalid'))).toThrow();

      expect(() => formatToIsoUtc('')).toThrow();
      expect(() => formatToIsoUtc('invalid-iso')).toThrow();
      expect(() => formatToIsoUtc('2026-02-30T10:00:00.000Z')).toThrow();
      expect(() => formatToIsoUtc(new Date('invalid'))).toThrow();
    });

    it('converts between storage format and HTML input values via toFormInputValue & fromFormInputValue', () => {
      expect(toFormInputValue('2026-11-20', true)).toBe('2026-11-20');
      expect(fromFormInputValue('2026-11-20', true)).toBe('2026-11-20');

      const originalIso = '2026-11-04T02:30:00.000Z';
      const localInput = toFormInputValue(originalIso, false);
      expect(localInput).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
      expect(fromFormInputValue(localInput, false)).toBe(originalIso);
    });

    it('expands MONTHLY (with month-end clamping) and YEARLY recurring events', () => {
      const monthlyEvent: Event = {
        ...sampleTimedEvent,
        startTime: '2026-01-31T08:00:00.000Z',
        endTime: '2026-01-31T09:00:00.000Z',
        recurrence: {
          frequency: 'MONTHLY',
          count: 3
        }
      };

      const monthlyInstances = expandRecurringEvent(monthlyEvent);
      expect(monthlyInstances).toHaveLength(3);
      expect(monthlyInstances[0].start).toBe('2026-01-31T08:00:00.000Z');
      expect(monthlyInstances[1].start).toBe('2026-02-28T08:00:00.000Z');
      expect(monthlyInstances[2].start).toBe('2026-03-31T08:00:00.000Z');
      expect(monthlyInstances[2].extendedProps.isRecurringInstance).toBe(true);

      const yearlyEvent: Event = {
        ...sampleAllDayEvent,
        startTime: '2026-11-10',
        endTime: '2026-11-11',
        recurrence: {
          frequency: 'YEARLY',
          count: 3
        }
      };

      const yearlyInstances = expandRecurringEvent(yearlyEvent);
      expect(yearlyInstances).toHaveLength(3);
      expect(yearlyInstances[0].start).toBe('2026-11-10');
      expect(yearlyInstances[1].start).toBe('2027-11-10');
      expect(yearlyInstances[1].end).toBe('2027-11-11');
      expect(yearlyInstances[2].start).toBe('2028-11-10');
    });

    it('shifts date-only strings accurately with addDaysToDateOnly and ignores ALL category filter', () => {
      expect(addDaysToDateOnly('2026-11-30', 1)).toBe('2026-12-01');
      expect(addDaysToDateOnly('2026-12-01', -1)).toBe('2026-11-30');

      const filtered = filterEvents([sampleTimedEvent, sampleAllDayEvent], {
        category: 'ALL'
      });
      expect(filtered).toHaveLength(2);
    });
  });
});
