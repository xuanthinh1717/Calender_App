import React, { useMemo } from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin, { EventResizeDoneArg } from '@fullcalendar/interaction';
import { DateSelectArg, EventClickArg, EventDropArg } from '@fullcalendar/core';
import { CalendarDisplayEvent, Event } from '../../types/models';
import { addDaysToDateOnly, formatDateOnly } from '../../utils/dateUtils';

export interface SelectedDateRange {
  startTime: string;
  endTime: string;
  isAllDay: boolean;
}

interface CalendarViewProps {
  displayEvents: CalendarDisplayEvent[];
  onDateSelect: (range: SelectedDateRange) => void;
  onEventClick: (event: Event, isRecurringInstance: boolean) => void;
  onEventTimeChange: (
    eventId: string,
    payload: { startTime: string; endTime: string; isAllDay: boolean }
  ) => Promise<void>;
  onRecurringDragNotice: (message: string) => void;
}

export const CalendarView: React.FC<CalendarViewProps> = ({
  displayEvents,
  onDateSelect,
  onEventClick,
  onEventTimeChange,
  onRecurringDragNotice
}) => {
  // FullCalendar uses exclusive end dates for all-day events, whereas db.json stores inclusive dates.
  const fullCalendarEvents = useMemo(
    () =>
      displayEvents.map((evt) => ({
        ...evt,
        end: evt.allDay ? addDaysToDateOnly(evt.end, 1) : evt.end
      })),
    [displayEvents]
  );

  const handleDateSelect = (selectInfo: DateSelectArg) => {
    selectInfo.view.calendar.unselect();

    if (selectInfo.allDay) {
      const startDate = formatDateOnly(selectInfo.startStr);
      const rawEnd = selectInfo.endStr
        ? addDaysToDateOnly(formatDateOnly(selectInfo.endStr), -1)
        : startDate;
      const endDate = rawEnd < startDate ? startDate : rawEnd;

      onDateSelect({
        startTime: startDate,
        endTime: endDate,
        isAllDay: true
      });
      return;
    }

    const startIso = selectInfo.start.toISOString();
    const endIso = selectInfo.end
      ? selectInfo.end.toISOString()
      : new Date(selectInfo.start.getTime() + 60 * 60 * 1000).toISOString();

    onDateSelect({
      startTime: startIso,
      endTime: endIso,
      isAllDay: false
    });
  };

  const handleEventClick = (clickInfo: EventClickArg) => {
    const props = clickInfo.event.extendedProps as {
      originalEvent?: Event;
      isRecurringInstance?: boolean;
    };
    if (!props.originalEvent) return;
    onEventClick(props.originalEvent, Boolean(props.isRecurringInstance));
  };

  const handleTimeMutation = async (info: EventDropArg | EventResizeDoneArg) => {
    const props = info.event.extendedProps as {
      originalEvent?: Event;
      isRecurringInstance?: boolean;
    };

    if (!props.originalEvent) {
      info.revert();
      return;
    }

    if (props.isRecurringInstance) {
      info.revert();
      onRecurringDragNotice(
        'Không thể kéo-thả trực tiếp bản sao sự kiện lặp. Vui lòng click vào sự kiện để chỉnh sửa chuỗi sự kiện gốc.'
      );
      return;
    }

    const original = props.originalEvent;
    const isAllDay = info.event.allDay;
    const nextStart = info.event.start;

    if (!nextStart) {
      info.revert();
      return;
    }

    let startTime: string;
    let endTime: string;

    if (isAllDay) {
      startTime = formatDateOnly(nextStart);
      if (info.event.end) {
        const inclusiveEnd = addDaysToDateOnly(formatDateOnly(info.event.end), -1);
        endTime = inclusiveEnd < startTime ? startTime : inclusiveEnd;
      } else {
        endTime = startTime;
      }
    } else {
      startTime = nextStart.toISOString();
      if (info.event.end) {
        endTime = info.event.end.toISOString();
      } else {
        const fallbackDuration = Math.max(
          30 * 60 * 1000,
          original.isAllDay
            ? 60 * 60 * 1000
            : new Date(original.endTime).getTime() - new Date(original.startTime).getTime()
        );
        endTime = new Date(nextStart.getTime() + fallbackDuration).toISOString();
      }
    }

    try {
      await onEventTimeChange(original.id, { startTime, endTime, isAllDay });
    } catch {
      info.revert();
    }
  };

  return (
    <div className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <FullCalendar
        plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
        initialView="dayGridMonth"
        headerToolbar={{
          left: 'prev,next today',
          center: 'title',
          right: 'dayGridMonth,timeGridWeek,timeGridDay'
        }}
        buttonText={{
          today: 'Hôm nay',
          month: 'Tháng',
          week: 'Tuần',
          day: 'Ngày'
        }}
        selectable={true}
        selectMirror={true}
        editable={true}
        dayMaxEvents={true}
        weekends={true}
        events={fullCalendarEvents}
        select={handleDateSelect}
        eventClick={handleEventClick}
        eventDrop={(arg) => void handleTimeMutation(arg)}
        eventResize={(arg) => void handleTimeMutation(arg)}
        height="auto"
        contentHeight={680}
      />
    </div>
  );
};
