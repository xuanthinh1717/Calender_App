import React, { useState } from 'react';
import {
  Calendar as CalendarIcon,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  Repeat,
  Trash2,
  X
} from 'lucide-react';
import {
  Calendar,
  CreateCalendarPayload,
  Event,
  UpdateCalendarPayload
} from '../../types/models';

const PRESET_COLORS = [
  '#3b82f6',
  '#10b981',
  '#8b5cf6',
  '#f59e0b',
  '#ef4444',
  '#ec4899',
  '#06b6d4',
  '#64748b'
];

interface SidebarCalendarsProps {
  calendars: Calendar[];
  events: Event[];
  onCreateCalendar: (payload: CreateCalendarPayload) => Promise<void>;
  onUpdateCalendar: (id: string, payload: UpdateCalendarPayload) => Promise<void>;
  onDeleteCalendar: (id: string) => Promise<void>;
  onSelectEvent: (event: Event) => void;
}

interface CalendarFormState {
  name: string;
  description: string;
  color: string;
  isDefault: boolean;
}

const DEFAULT_FORM_STATE: CalendarFormState = {
  name: '',
  description: '',
  color: '#3b82f6',
  isDefault: false
};

export const SidebarCalendars: React.FC<SidebarCalendarsProps> = ({
  calendars,
  events,
  onCreateCalendar,
  onUpdateCalendar,
  onDeleteCalendar,
  onSelectEvent
}) => {
  const [formMode, setFormMode] = useState<'closed' | 'create' | 'edit'>('closed');
  const [editingCalendarId, setEditingCalendarId] = useState<string | null>(null);
  const [formState, setFormState] = useState<CalendarFormState>(DEFAULT_FORM_STATE);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyCalendarId, setBusyCalendarId] = useState<string | null>(null);

  const openCreateForm = () => {
    setFormMode('create');
    setEditingCalendarId(null);
    setFormState(DEFAULT_FORM_STATE);
    setFormError(null);
    setConfirmDeleteId(null);
  };

  const openEditForm = (cal: Calendar) => {
    setFormMode('edit');
    setEditingCalendarId(cal.id);
    setFormState({
      name: cal.name,
      description: cal.description,
      color: cal.color,
      isDefault: cal.isDefault
    });
    setFormError(null);
    setConfirmDeleteId(null);
  };

  const closeForm = () => {
    setFormMode('closed');
    setEditingCalendarId(null);
    setFormError(null);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formState.name.trim() === '') {
      setFormError('Vui lòng nhập tên lịch.');
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      if (formMode === 'create') {
        await onCreateCalendar({
          name: formState.name.trim(),
          description: formState.description.trim(),
          color: formState.color,
          isDefault: formState.isDefault,
          isVisible: true
        });
      } else if (formMode === 'edit' && editingCalendarId) {
        await onUpdateCalendar(editingCalendarId, {
          name: formState.name.trim(),
          description: formState.description.trim(),
          color: formState.color,
          isDefault: formState.isDefault
        });
      }
      closeForm();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Không thể lưu lịch.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleVisibility = async (cal: Calendar) => {
    setBusyCalendarId(cal.id);
    try {
      await onUpdateCalendar(cal.id, { isVisible: !cal.isVisible });
    } finally {
      setBusyCalendarId(null);
    }
  };

  const handleConfirmDelete = async (id: string) => {
    setBusyCalendarId(id);
    try {
      await onDeleteCalendar(id);
      setConfirmDeleteId(null);
    } finally {
      setBusyCalendarId(null);
    }
  };

  return (
    <aside className="flex w-full flex-col gap-5 lg:w-80 lg:shrink-0">
      {/* Calendars List Card */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-slate-700">
            <CalendarIcon className="h-4 w-4 shrink-0 text-blue-600" />
            Danh sách Lịch
          </h2>
          <button
            type="button"
            onClick={formMode === 'create' ? closeForm : openCreateForm}
            className="flex shrink-0 items-center gap-1 rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-blue-50 hover:text-blue-600"
          >
            {formMode === 'create' ? (
              <>
                <X className="h-3.5 w-3.5" />
                Đóng
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" />
                Thêm lịch
              </>
            )}
          </button>
        </div>

        {/* Inline Create / Edit Calendar Form */}
        {formMode !== 'closed' && (
          <form
            onSubmit={(e) => void handleFormSubmit(e)}
            className="mb-3 space-y-2.5 rounded-lg border border-blue-100 bg-blue-50/40 p-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-blue-800">
                {formMode === 'create' ? 'Tạo lịch mới' : 'Chỉnh sửa lịch'}
              </span>
              <button
                type="button"
                onClick={closeForm}
                className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {formError && (
              <p className="rounded bg-red-50 px-2 py-1 text-xs text-red-600">{formError}</p>
            )}

            <input
              type="text"
              value={formState.name}
              onChange={(e) => setFormState((prev) => ({ ...prev, name: e.target.value }))}
              placeholder="Tên lịch (bắt buộc)"
              className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
            />

            <input
              type="text"
              value={formState.description}
              onChange={(e) =>
                setFormState((prev) => ({ ...prev, description: e.target.value }))
              }
              placeholder="Mô tả ngắn (tùy chọn)"
              className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
            />

            <div className="flex flex-wrap items-center gap-1.5">
              {PRESET_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setFormState((prev) => ({ ...prev, color: hex }))}
                  className={`h-5 w-5 rounded-full border-2 transition ${
                    formState.color === hex
                      ? 'scale-110 border-slate-900'
                      : 'border-transparent hover:scale-105'
                  }`}
                  style={{ backgroundColor: hex }}
                  aria-label={`Chọn màu ${hex}`}
                />
              ))}
              <input
                type="color"
                value={formState.color}
                onChange={(e) => setFormState((prev) => ({ ...prev, color: e.target.value }))}
                className="h-5 w-6 cursor-pointer rounded border border-slate-200 bg-white p-0"
                title="Chọn màu tùy chỉnh"
              />
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={formState.isDefault}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, isDefault: e.target.checked }))
                }
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              Đặt làm lịch mặc định
            </label>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={closeForm}
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-md bg-blue-600 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {submitting ? 'Đang lưu...' : formMode === 'create' ? 'Tạo lịch' : 'Lưu thay đổi'}
              </button>
            </div>
          </form>
        )}

        <ul className="space-y-1.5">
          {calendars.map((cal) => (
            <li key={cal.id} className="space-y-1">
              <div
                className={`group flex items-center justify-between gap-2 overflow-hidden rounded-lg px-2 py-2 transition hover:bg-slate-50 ${
                  cal.isVisible ? '' : 'opacity-50'
                }`}
              >
                <button
                  type="button"
                  disabled={busyCalendarId === cal.id}
                  onClick={() => void handleToggleVisibility(cal)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                >
                  <span
                    className="flex h-4 w-4 shrink-0 items-center justify-center rounded"
                    style={{
                      backgroundColor: cal.isVisible ? cal.color : 'transparent',
                      border: `2px solid ${cal.color}`
                    }}
                  >
                    {cal.isVisible && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-medium text-slate-800">
                        {cal.name}
                      </span>
                      {cal.isDefault && (
                        <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                          Mặc định
                        </span>
                      )}
                    </div>
                    {cal.description && (
                      <p className="truncate text-xs text-slate-400">{cal.description}</p>
                    )}
                  </div>
                </button>

                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    disabled={busyCalendarId === cal.id}
                    onClick={() => void handleToggleVisibility(cal)}
                    className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                    title={cal.isVisible ? 'Ẩn lịch' : 'Hiện lịch'}
                  >
                    {cal.isVisible ? (
                      <Eye className="h-3.5 w-3.5" />
                    ) : (
                      <EyeOff className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditForm(cal)}
                    className="rounded p-1 text-slate-400 opacity-0 transition hover:bg-blue-50 hover:text-blue-600 group-hover:opacity-100"
                    title="Chỉnh sửa lịch"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  {!cal.isDefault && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDeleteId((prev) => (prev === cal.id ? null : cal.id))
                      }
                      className="rounded p-1 text-slate-400 opacity-0 transition hover:bg-red-50 hover:text-red-600 group-hover:opacity-100"
                      title="Xóa lịch"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {confirmDeleteId === cal.id && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
                  <p className="font-medium">
                    Xóa lịch &quot;{cal.name}&quot; sẽ xóa toàn bộ sự kiện thuộc lịch này. Tiếp tục?
                  </p>
                  <div className="mt-2 flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="rounded bg-white px-2 py-1 font-medium text-slate-600 hover:bg-slate-100"
                    >
                      Hủy
                    </button>
                    <button
                      type="button"
                      disabled={busyCalendarId === cal.id}
                      onClick={() => void handleConfirmDelete(cal.id)}
                      className="rounded bg-red-600 px-2 py-1 font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                    >
                      {busyCalendarId === cal.id ? 'Đang xóa...' : 'Xác nhận xóa'}
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>

      {/* Events List Card */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold uppercase tracking-wider text-slate-700">
            Sự kiện ({events.length})
          </h3>
        </div>
        <div className="max-h-[360px] space-y-2 overflow-y-auto pr-1">
          {events.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-400">
              Không có sự kiện phù hợp.
            </p>
          ) : (
            events.map((evt) => (
              <button
                key={evt.id}
                type="button"
                onClick={() => onSelectEvent(evt)}
                className="flex w-full items-start gap-2.5 rounded-lg border border-slate-100 bg-slate-50/60 p-2.5 text-left transition hover:border-blue-200 hover:bg-blue-50/40"
              >
                <span
                  className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: evt.color }}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <p className="truncate text-sm font-semibold text-slate-800">
                      {evt.title}
                    </p>
                    {evt.recurrence && (
                      <Repeat className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {evt.isAllDay
                      ? `Cả ngày (${evt.startTime}${
                          evt.endTime !== evt.startTime ? ` → ${evt.endTime}` : ''
                        })`
                      : new Date(evt.startTime).toLocaleString('vi-VN', {
                          dateStyle: 'short',
                          timeStyle: 'short'
                        })}
                  </p>
                  {evt.location && (
                    <p className="truncate text-[11px] text-slate-400">{evt.location}</p>
                  )}
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </aside>
  );
};
