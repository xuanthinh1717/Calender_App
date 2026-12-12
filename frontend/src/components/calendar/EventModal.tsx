import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Clock,
  MapPin,
  Plus,
  Repeat,
  Trash2,
  UserPlus,
  Users,
  X
} from 'lucide-react';
import { calendarApi } from '../../api/calendarApi';
import {
  AttendeeStatus,
  Calendar,
  CreateEventPayload,
  Event,
  EventAttendee,
  RecurrenceFrequency,
  RecurrenceRule,
  UpdateEventPayload
} from '../../types/models';
import {
  formatDateOnly,
  fromFormInputValue,
  toFormInputValue
} from '../../utils/dateUtils';
import { SelectedDateRange } from './CalendarView';

const PRESET_CATEGORIES = ['Meeting', 'Work', 'Personal', 'Health', 'Study', 'General'];
const PRESET_REMINDERS = [
  { minutes: 5, label: '5 phút' },
  { minutes: 10, label: '10 phút' },
  { minutes: 15, label: '15 phút' },
  { minutes: 30, label: '30 phút' },
  { minutes: 60, label: '1 giờ' },
  { minutes: 1440, label: '1 ngày' }
];
const PRESET_COLORS = [
  '#3b82f6',
  '#2563eb',
  '#10b981',
  '#059669',
  '#8b5cf6',
  '#f59e0b',
  '#ef4444',
  '#ec4899'
];

interface EventModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  event: Event | null;
  isRecurringInstance: boolean;
  initialRange: SelectedDateRange | null;
  calendars: Calendar[];
  onClose: () => void;
  onCreateEvent: (payload: CreateEventPayload) => Promise<void>;
  onUpdateEvent: (id: string, payload: UpdateEventPayload) => Promise<void>;
  onDeleteEvent: (id: string) => Promise<void>;
}

type RecurrenceOption = 'NONE' | RecurrenceFrequency;
type RecurrenceEndMode = 'count' | 'endDate';

export const EventModal: React.FC<EventModalProps> = ({
  isOpen,
  mode,
  event,
  isRecurringInstance,
  initialRange,
  calendars,
  onClose,
  onCreateEvent,
  onUpdateEvent,
  onDeleteEvent
}) => {
  const [title, setTitle] = useState('');
  const [calendarId, setCalendarId] = useState('');
  const [category, setCategory] = useState('Work');
  const [color, setColor] = useState('#3b82f6');
  const [isAllDay, setIsAllDay] = useState(false);
  const [startInput, setStartInput] = useState('');
  const [endInput, setEndInput] = useState('');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');

  const [recurrenceFreq, setRecurrenceFreq] = useState<RecurrenceOption>('NONE');
  const [recurrenceEndMode, setRecurrenceEndMode] = useState<RecurrenceEndMode>('count');
  const [recurrenceCount, setRecurrenceCount] = useState<string>('5');
  const [recurrenceEndDate, setRecurrenceEndDate] = useState<string>('');

  const [reminderMinutes, setReminderMinutes] = useState<number[]>([15]);
  const [customReminderInput, setCustomReminderInput] = useState('');

  const [attendees, setAttendees] = useState<EventAttendee[]>([]);
  const [attendeesLoading, setAttendeesLoading] = useState(false);
  const [newAttendeeEmail, setNewAttendeeEmail] = useState('');
  const [attendeeError, setAttendeeError] = useState<string | null>(null);
  const [attendeeBusy, setAttendeeBusy] = useState(false);

  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    setValidationError(null);
    setAttendeeError(null);
    setConfirmingDelete(false);
    setCustomReminderInput('');
    setNewAttendeeEmail('');

    if (mode === 'edit' && event) {
      setTitle(event.title);
      setCalendarId(event.calendarId);
      setCategory(event.category || 'General');
      setColor(event.color || '#3b82f6');
      setIsAllDay(event.isAllDay);
      setStartInput(toFormInputValue(event.startTime, event.isAllDay));
      setEndInput(toFormInputValue(event.endTime, event.isAllDay));
      setLocation(event.location);
      setDescription(event.description);

      if (event.recurrence) {
        setRecurrenceFreq(event.recurrence.frequency);
        if (event.recurrence.endDate) {
          setRecurrenceEndMode('endDate');
          setRecurrenceEndDate(formatDateOnly(event.recurrence.endDate));
          setRecurrenceCount(String(event.recurrence.count ?? 5));
        } else {
          setRecurrenceEndMode('count');
          setRecurrenceCount(String(event.recurrence.count ?? 5));
          setRecurrenceEndDate('');
        }
      } else {
        setRecurrenceFreq('NONE');
        setRecurrenceEndMode('count');
        setRecurrenceCount('5');
        setRecurrenceEndDate('');
      }

      setReminderMinutes([...event.reminderMinutes]);
      return;
    }

    // Create mode defaults
    const defaultCal = calendars.find((c) => c.isDefault) ?? calendars[0];
    setTitle('');
    setCalendarId(defaultCal?.id ?? '');
    setCategory('Work');
    setColor(defaultCal?.color ?? '#3b82f6');
    setLocation('');
    setDescription('');
    setRecurrenceFreq('NONE');
    setRecurrenceEndMode('count');
    setRecurrenceCount('5');
    setRecurrenceEndDate('');
    setReminderMinutes([15]);
    setAttendees([]);

    if (initialRange) {
      setIsAllDay(initialRange.isAllDay);
      setStartInput(toFormInputValue(initialRange.startTime, initialRange.isAllDay));
      setEndInput(toFormInputValue(initialRange.endTime, initialRange.isAllDay));
    } else {
      const now = new Date();
      now.setMinutes(0, 0, 0);
      const startDefault = new Date(now.getTime() + 60 * 60 * 1000);
      const endDefault = new Date(startDefault.getTime() + 60 * 60 * 1000);
      setIsAllDay(false);
      setStartInput(toFormInputValue(startDefault.toISOString(), false));
      setEndInput(toFormInputValue(endDefault.toISOString(), false));
    }
  }, [isOpen, mode, event, initialRange, calendars]);

  // Load attendees when editing an existing event
  useEffect(() => {
    if (!isOpen || mode !== 'edit' || !event) {
      setAttendees([]);
      return;
    }

    let cancelled = false;
    setAttendeesLoading(true);
    calendarApi
      .getAttendees(event.id)
      .then((list) => {
        if (!cancelled) {
          setAttendees(list);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setAttendeeError(
            err instanceof Error ? err.message : 'Không thể tải danh sách người tham dự.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setAttendeesLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, mode, event]);

  if (!isOpen) return null;

  const handleCalendarChange = (nextCalendarId: string) => {
    setCalendarId(nextCalendarId);
    if (mode === 'create') {
      const selected = calendars.find((c) => c.id === nextCalendarId);
      if (selected) {
        setColor(selected.color);
      }
    }
  };

  const handleToggleAllDay = (nextAllDay: boolean) => {
    setIsAllDay(nextAllDay);
    if (nextAllDay) {
      const startDate = startInput ? startInput.slice(0, 10) : formatDateOnly(new Date());
      const endDate = endInput ? endInput.slice(0, 10) : startDate;
      setStartInput(startDate);
      setEndInput(endDate < startDate ? startDate : endDate);
    } else {
      const startBase = startInput ? startInput.slice(0, 10) : formatDateOnly(new Date());
      const endBase = endInput ? endInput.slice(0, 10) : startBase;
      setStartInput(`${startBase}T09:00`);
      setEndInput(`${endBase}T10:00`);
    }
  };

  const togglePresetReminder = (minutes: number) => {
    setReminderMinutes((prev) =>
      prev.includes(minutes)
        ? prev.filter((item) => item !== minutes)
        : [...prev, minutes].sort((a, b) => a - b)
    );
  };

  const handleAddCustomReminder = () => {
    const parsed = Number(customReminderInput);
    if (!Number.isFinite(parsed) || parsed < 0 || customReminderInput.trim() === '') {
      return;
    }
    const rounded = Math.round(parsed);
    if (!reminderMinutes.includes(rounded)) {
      setReminderMinutes((prev) => [...prev, rounded].sort((a, b) => a - b));
    }
    setCustomReminderInput('');
  };

  const handleAddAttendee = async () => {
    if (!event) return;
    const trimmed = newAttendeeEmail.trim();
    if (!trimmed) {
      setAttendeeError('Vui lòng nhập email người tham dự.');
      return;
    }

    setAttendeeBusy(true);
    setAttendeeError(null);
    try {
      const created = await calendarApi.addAttendee({
        eventId: event.id,
        email: trimmed
      });
      setAttendees((prev) => [...prev, created]);
      setNewAttendeeEmail('');
    } catch (err) {
      setAttendeeError(err instanceof Error ? err.message : 'Không thể thêm người tham dự.');
    } finally {
      setAttendeeBusy(false);
    }
  };

  const handleAttendeeStatusChange = async (id: string, status: AttendeeStatus) => {
    setAttendeeBusy(true);
    setAttendeeError(null);
    try {
      const updated = await calendarApi.updateAttendeeStatus(id, status);
      setAttendees((prev) => prev.map((a) => (a.id === id ? updated : a)));
    } catch (err) {
      setAttendeeError(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái.');
    } finally {
      setAttendeeBusy(false);
    }
  };

  const handleDeleteAttendee = async (id: string) => {
    setAttendeeBusy(true);
    setAttendeeError(null);
    try {
      await calendarApi.deleteAttendee(id);
      setAttendees((prev) => prev.filter((a) => a.id !== id));
    } catch (err) {
      setAttendeeError(err instanceof Error ? err.message : 'Không thể xóa người tham dự.');
    } finally {
      setAttendeeBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    if (title.trim() === '') {
      setValidationError('Tiêu đề sự kiện không được để trống.');
      return;
    }

    if (!calendarId) {
      setValidationError('Vui lòng chọn lịch cho sự kiện.');
      return;
    }

    if (!startInput || !endInput) {
      setValidationError('Vui lòng chọn đầy đủ thời gian bắt đầu và kết thúc.');
      return;
    }

    let normalizedStart: string;
    let normalizedEnd: string;
    try {
      normalizedStart = fromFormInputValue(startInput, isAllDay);
      normalizedEnd = fromFormInputValue(endInput, isAllDay);
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'Thời gian không hợp lệ.');
      return;
    }

    if (isAllDay) {
      if (normalizedEnd < normalizedStart) {
        setValidationError('Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu.');
        return;
      }
    } else if (new Date(normalizedEnd).getTime() < new Date(normalizedStart).getTime()) {
      setValidationError('Thời gian kết thúc phải lớn hơn hoặc bằng thời gian bắt đầu.');
      return;
    }

    let recurrence: RecurrenceRule | null = null;
    if (recurrenceFreq !== 'NONE') {
      if (recurrenceEndMode === 'count') {
        const parsedCount = Number(recurrenceCount);
        if (!Number.isInteger(parsedCount) || parsedCount < 1) {
          setValidationError('Số lần lặp lại phải là số nguyên dương.');
          return;
        }
        recurrence = { frequency: recurrenceFreq, count: parsedCount };
      } else {
        if (!recurrenceEndDate) {
          setValidationError('Vui lòng chọn ngày kết thúc cho chuỗi lặp lại.');
          return;
        }
        recurrence = {
          frequency: recurrenceFreq,
          endDate: formatDateOnly(recurrenceEndDate)
        };
      }
    }

    const payload: CreateEventPayload = {
      calendarId,
      title: title.trim(),
      description: description.trim(),
      startTime: normalizedStart,
      endTime: normalizedEnd,
      isAllDay,
      location: location.trim(),
      color,
      category: category.trim() || 'General',
      recurrence,
      reminderMinutes
    };

    setSubmitting(true);
    try {
      if (mode === 'create') {
        await onCreateEvent(payload);
      } else if (event) {
        await onUpdateEvent(event.id, payload as UpdateEventPayload);
      }
      onClose();
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'Không thể lưu sự kiện.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!event) return;
    setSubmitting(true);
    setValidationError(null);
    try {
      await onDeleteEvent(event.id);
      onClose();
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'Không thể xóa sự kiện.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span
              className="h-3.5 w-3.5 rounded-full"
              style={{ backgroundColor: color }}
            />
            <h2 className="text-base font-bold text-slate-900">
              {mode === 'create' ? 'Tạo sự kiện mới' : 'Chi tiết & Chỉnh sửa sự kiện'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Đóng"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <form
          id="event-modal-form"
          onSubmit={(e) => void handleSubmit(e)}
          className="flex-1 space-y-4 overflow-y-auto px-6 py-5"
        >
          {isRecurringInstance && mode === 'edit' && (
            <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-800">
              <Repeat className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
              <span>
                Bạn đang chỉnh sửa <strong>chuỗi sự kiện lặp gốc</strong>. Mọi thay đổi sẽ áp dụng
                cho toàn bộ các lần lặp của sự kiện này.
              </span>
            </div>
          )}

          {validationError && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{validationError}</span>
            </div>
          )}

          {/* Title */}
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Tiêu đề sự kiện *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ví dụ: Họp Sprint Planning..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </div>

          {/* Calendar & Category */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Lịch *
              </label>
              <select
                value={calendarId}
                onChange={(e) => handleCalendarChange(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
              >
                {calendars.map((cal) => (
                  <option key={cal.id} value={cal.id}>
                    {cal.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Danh mục
              </label>
              <select
                value={PRESET_CATEGORIES.includes(category) ? category : 'General'}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
              >
                {PRESET_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* All-day toggle & Date/Time */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="mb-3 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <Clock className="h-3.5 w-3.5 text-blue-600" />
                Thời gian
              </span>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={isAllDay}
                  onChange={(e) => handleToggleAllDay(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                Sự kiện cả ngày
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-slate-500">Bắt đầu *</label>
                <input
                  type={isAllDay ? 'date' : 'datetime-local'}
                  value={startInput}
                  onChange={(e) => setStartInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">Kết thúc *</label>
                <input
                  type={isAllDay ? 'date' : 'datetime-local'}
                  value={endInput}
                  onChange={(e) => setEndInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Location & Color */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <MapPin className="h-3.5 w-3.5 text-slate-400" />
                Địa điểm
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Phòng họp, link Meet..."
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Màu hiển thị
              </label>
              <div className="flex flex-wrap items-center gap-2 py-1.5">
                {PRESET_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setColor(hex)}
                    className={`h-6 w-6 rounded-full border-2 transition ${
                      color === hex ? 'scale-110 border-slate-900' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: hex }}
                    aria-label={`Chọn màu ${hex}`}
                  />
                ))}
                <input
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="h-6 w-8 cursor-pointer rounded border border-slate-200 bg-white p-0"
                />
              </div>
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Mô tả chi tiết
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ghi chú nội dung cuộc họp, tài liệu chuẩn bị..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
            />
          </div>

          {/* Recurrence */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <label className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <Repeat className="h-3.5 w-3.5 text-blue-600" />
              Lặp lại (Recurrence)
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <select
                value={recurrenceFreq}
                onChange={(e) => setRecurrenceFreq(e.target.value as RecurrenceOption)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
              >
                <option value="NONE">Không lặp lại</option>
                <option value="DAILY">Hàng ngày (DAILY)</option>
                <option value="WEEKLY">Hàng tuần (WEEKLY)</option>
                <option value="MONTHLY">Hàng tháng (MONTHLY)</option>
                <option value="YEARLY">Hàng năm (YEARLY)</option>
              </select>

              {recurrenceFreq !== 'NONE' && (
                <div className="flex items-center gap-2">
                  <select
                    value={recurrenceEndMode}
                    onChange={(e) =>
                      setRecurrenceEndMode(e.target.value as RecurrenceEndMode)
                    }
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
                  >
                    <option value="count">Số lần</option>
                    <option value="endDate">Đến ngày</option>
                  </select>

                  {recurrenceEndMode === 'count' ? (
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={recurrenceCount}
                      onChange={(e) => setRecurrenceCount(e.target.value)}
                      className="w-24 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
                    />
                  ) : (
                    <input
                      type="date"
                      value={recurrenceEndDate}
                      onChange={(e) => setRecurrenceEndDate(e.target.value)}
                      className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
                    />
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Reminders */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <label className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <Bell className="h-3.5 w-3.5 text-blue-600" />
              Nhắc lịch trước (phút)
            </label>
            <div className="flex flex-wrap gap-2">
              {PRESET_REMINDERS.map((preset) => {
                const active = reminderMinutes.includes(preset.minutes);
                return (
                  <button
                    key={preset.minutes}
                    type="button"
                    onClick={() => togglePresetReminder(preset.minutes)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                      active
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {/* Custom reminders chips + input */}
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              {reminderMinutes
                .filter((m) => !PRESET_REMINDERS.some((p) => p.minutes === m))
                .map((m) => (
                  <span
                    key={m}
                    className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-medium text-blue-800"
                  >
                    {m} phút
                    <button
                      type="button"
                      onClick={() => togglePresetReminder(m)}
                      className="hover:text-blue-950"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}

              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={0}
                  value={customReminderInput}
                  onChange={(e) => setCustomReminderInput(e.target.value)}
                  placeholder="Tùy chỉnh (phút)"
                  className="w-36 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddCustomReminder}
                  className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  <Plus className="h-3 w-3" />
                  Thêm
                </button>
              </div>
            </div>
          </div>

          {/* Attendees section (Edit mode only) */}
          {mode === 'edit' && event && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
                  <Users className="h-3.5 w-3.5 text-blue-600" />
                  Người tham dự ({attendees.length})
                </span>
              </div>

              {attendeeError && (
                <p className="mb-2 rounded bg-red-50 px-2.5 py-1.5 text-xs text-red-600">
                  {attendeeError}
                </p>
              )}

              <div className="mb-3 flex gap-2">
                <input
                  type="email"
                  value={newAttendeeEmail}
                  onChange={(e) => setNewAttendeeEmail(e.target.value)}
                  placeholder="Nhập email người tham dự..."
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={attendeeBusy}
                  onClick={() => void handleAddAttendee()}
                  className="flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-50"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Mời
                </button>
              </div>

              {attendeesLoading ? (
                <p className="text-xs text-slate-400">Đang tải danh sách người tham dự...</p>
              ) : attendees.length === 0 ? (
                <p className="text-xs text-slate-400">Chưa có người tham dự nào.</p>
              ) : (
                <ul className="space-y-1.5">
                  {attendees.map((att) => (
                    <li
                      key={att.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
                    >
                      <span className="truncate font-medium text-slate-700">{att.email}</span>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <select
                          value={att.status}
                          disabled={attendeeBusy}
                          onChange={(e) =>
                            void handleAttendeeStatusChange(
                              att.id,
                              e.target.value as AttendeeStatus
                            )
                          }
                          className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
                        >
                          <option value="PENDING">PENDING</option>
                          <option value="ACCEPTED">ACCEPTED</option>
                          <option value="DECLINED">DECLINED</option>
                        </select>
                        <button
                          type="button"
                          disabled={attendeeBusy}
                          onClick={() => void handleDeleteAttendee(att.id)}
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          title="Xóa người tham dự"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Delete confirmation box */}
          {mode === 'edit' && confirmingDelete && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-700">
              <p className="font-semibold">
                Bạn có chắc chắn muốn xóa sự kiện &quot;{event?.title}&quot;? Hành động này sẽ xóa
                kèm người tham dự và thông báo liên quan.
              </p>
              <div className="mt-2.5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(false)}
                  className="rounded-lg bg-white px-3 py-1.5 font-medium text-slate-600 hover:bg-slate-100"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleConfirmDelete()}
                  className="rounded-lg bg-red-600 px-3 py-1.5 font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {submitting ? 'Đang xóa...' : 'Xác nhận xóa sự kiện'}
                </button>
              </div>
            </div>
          )}
        </form>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-6 py-3.5">
          <div>
            {mode === 'edit' && !confirmingDelete && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmingDelete(true)}
                className="flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-xs font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" />
                Xóa sự kiện
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
            >
              Hủy
            </button>
            <button
              type="submit"
              form="event-modal-form"
              disabled={submitting}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50"
            >
              {submitting
                ? 'Đang lưu...'
                : mode === 'create'
                  ? 'Tạo sự kiện'
                  : 'Lưu thay đổi'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
