import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Info, X } from 'lucide-react';
import { calendarApi } from '../api/calendarApi';
import { CalendarView, SelectedDateRange } from '../components/calendar/CalendarView';
import { EventModal } from '../components/calendar/EventModal';
import { SidebarCalendars } from '../components/calendar/SidebarCalendars';
import { Navbar } from '../components/layout/Navbar';
import {
  Calendar,
  CalendarDisplayEvent,
  CreateCalendarPayload,
  CreateEventPayload,
  Event,
  Notification,
  UpdateCalendarPayload,
  UpdateEventPayload
} from '../types/models';
import { expandRecurringEvent, filterEvents } from '../utils/dateUtils';

const DEFAULT_CATEGORIES = ['Meeting', 'Work', 'Personal', 'Health', 'Study'];
const REMINDER_POLL_INTERVAL_MS = 30_000;

interface EventModalState {
  isOpen: boolean;
  mode: 'create' | 'edit';
  event: Event | null;
  isRecurringInstance: boolean;
  initialRange: SelectedDateRange | null;
}

const CLOSED_MODAL: EventModalState = {
  isOpen: false,
  mode: 'create',
  event: null,
  isRecurringInstance: false,
  initialRange: null
};

export const CalendarPage: React.FC = () => {
  const [calendars, setCalendars] = useState<Calendar[]>([]);
  const [events, setEvents] = useState<Event[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [modalState, setModalState] = useState<EventModalState>(CLOSED_MODAL);

  const fetchCalendarData = useCallback(async () => {
    try {
      setError(null);
      const [calData, evtData, notifData] = await Promise.all([
        calendarApi.getCalendars(),
        calendarApi.getEvents(),
        calendarApi.getNotifications()
      ]);
      setCalendars(calData);
      setEvents(evtData);
      setNotifications(notifData);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể kết nối tới Backend API (http://localhost:4000)'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchCalendarData();
  }, [fetchCalendarData]);

  // Poll backend notifications periodically to sync badge and dropdown with backend scheduler
  useEffect(() => {
    const syncNotifications = async () => {
      try {
        const latestNotifications = await calendarApi.getNotifications();
        setNotifications(latestNotifications);
      } catch (err) {
        console.error('[CalendarPage] Failed to sync notifications:', err);
      }
    };

    const timer = window.setInterval(() => {
      void syncNotifications();
    }, REMINDER_POLL_INTERVAL_MS);

    return () => {
      window.clearInterval(timer);
    };
  }, []);

  const categories = useMemo(() => {
    const set = new Set<string>(DEFAULT_CATEGORIES);
    for (const evt of events) {
      if (evt.category && evt.category.trim() !== '') {
        set.add(evt.category.trim());
      }
    }
    return Array.from(set);
  }, [events]);

  const visibleCalendarIds = useMemo(
    () => new Set(calendars.filter((cal) => cal.isVisible).map((cal) => cal.id)),
    [calendars]
  );

  const filteredEvents = useMemo(
    () =>
      filterEvents(events, {
        visibleCalendarIds,
        searchQuery,
        category: selectedCategory
      }),
    [events, visibleCalendarIds, searchQuery, selectedCategory]
  );

  const displayEvents: CalendarDisplayEvent[] = useMemo(
    () => filteredEvents.flatMap((event) => expandRecurringEvent(event)),
    [filteredEvents]
  );

  // Calendar CRUD handlers
  const handleCreateCalendar = async (payload: CreateCalendarPayload) => {
    await calendarApi.createCalendar(payload);
    const freshCalendars = await calendarApi.getCalendars();
    setCalendars(freshCalendars);
  };

  const handleUpdateCalendar = async (id: string, payload: UpdateCalendarPayload) => {
    await calendarApi.updateCalendar(id, payload);
    const freshCalendars = await calendarApi.getCalendars();
    setCalendars(freshCalendars);
  };

  const handleDeleteCalendar = async (id: string) => {
    try {
      setError(null);
      await calendarApi.deleteCalendar(id);
      const [calData, evtData, notifData] = await Promise.all([
        calendarApi.getCalendars(),
        calendarApi.getEvents(),
        calendarApi.getNotifications()
      ]);
      setCalendars(calData);
      setEvents(evtData);
      setNotifications(notifData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa lịch.');
    }
  };

  // Event CRUD handlers
  const handleCreateEvent = async (payload: CreateEventPayload) => {
    const created = await calendarApi.createEvent(payload);
    setEvents((prev) => [...prev, created]);
  };

  const handleUpdateEvent = async (id: string, payload: UpdateEventPayload) => {
    const updated = await calendarApi.updateEvent(id, payload);
    setEvents((prev) => prev.map((evt) => (evt.id === id ? updated : evt)));
  };

  const handleDeleteEvent = async (id: string) => {
    await calendarApi.deleteEvent(id);
    setEvents((prev) => prev.filter((evt) => evt.id !== id));
    setNotifications((prev) => prev.filter((n) => n.eventId !== id));
  };

  const handleEventTimeChange = async (
    eventId: string,
    payload: { startTime: string; endTime: string; isAllDay: boolean }
  ) => {
    try {
      setError(null);
      await handleUpdateEvent(eventId, payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật thời gian sự kiện.');
      throw err;
    }
  };

  // Notification handlers
  const handleToggleNotificationRead = async (id: string, isRead: boolean) => {
    const updated = await calendarApi.markNotificationRead(id, isRead);
    setNotifications((prev) => prev.map((n) => (n.id === id ? updated : n)));
  };

  const handleMarkAllNotificationsRead = async () => {
    const updatedList = await calendarApi.markAllNotificationsRead();
    setNotifications(updatedList);
  };

  const handleDeleteNotification = async (id: string) => {
    await calendarApi.deleteNotification(id);
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  };

  // Modal openers
  const openCreateModal = (initialRange: SelectedDateRange | null = null) => {
    setModalState({
      isOpen: true,
      mode: 'create',
      event: null,
      isRecurringInstance: false,
      initialRange
    });
  };

  const openEditModal = (event: Event, isRecurringInstance = false) => {
    setModalState({
      isOpen: true,
      mode: 'edit',
      event,
      isRecurringInstance,
      initialRange: null
    });
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        selectedCategory={selectedCategory}
        categories={categories}
        onCategoryChange={setSelectedCategory}
        notifications={notifications}
        onToggleNotificationRead={handleToggleNotificationRead}
        onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
        onDeleteNotification={handleDeleteNotification}
        onCreateEvent={() => openCreateModal(null)}
      />

      <main className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6">
        {error && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void fetchCalendarData()}
              className="shrink-0 rounded-lg bg-amber-600 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-700"
            >
              Thử lại
            </button>
          </div>
        )}

        {notice && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
            <div className="flex items-center gap-2">
              <Info className="h-4 w-4 shrink-0 text-blue-600" />
              <span>{notice}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="rounded p-1 text-blue-600 hover:bg-blue-100"
              aria-label="Đóng thông báo"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {loading ? (
          <div className="flex h-96 items-center justify-center rounded-xl border border-slate-200 bg-white">
            <p className="text-sm font-medium text-slate-500">
              Đang tải dữ liệu lịch và sự kiện...
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-6 lg:flex-row">
            <SidebarCalendars
              calendars={calendars}
              events={filteredEvents}
              onCreateCalendar={handleCreateCalendar}
              onUpdateCalendar={handleUpdateCalendar}
              onDeleteCalendar={handleDeleteCalendar}
              onSelectEvent={(evt) => openEditModal(evt, false)}
            />

            <CalendarView
              displayEvents={displayEvents}
              onDateSelect={(range) => openCreateModal(range)}
              onEventClick={(evt, isRecurring) => openEditModal(evt, isRecurring)}
              onEventTimeChange={handleEventTimeChange}
              onRecurringDragNotice={(msg) => setNotice(msg)}
            />
          </div>
        )}
      </main>

      <EventModal
        isOpen={modalState.isOpen}
        mode={modalState.mode}
        event={modalState.event}
        isRecurringInstance={modalState.isRecurringInstance}
        initialRange={modalState.initialRange}
        calendars={calendars}
        onClose={() => setModalState(CLOSED_MODAL)}
        onCreateEvent={handleCreateEvent}
        onUpdateEvent={handleUpdateEvent}
        onDeleteEvent={handleDeleteEvent}
      />
    </div>
  );
};
