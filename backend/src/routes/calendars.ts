import { Router, Request, Response } from 'express';
import {
  createCalendar,
  deleteCalendar,
  getAllCalendars,
  getCalendarById,
  updateCalendar
} from '../services/calendarService';
import { ServiceError } from '../types/errors';
import { CreateCalendarInput, UpdateCalendarInput } from '../types/models';

const router = Router();

function handleError(res: Response, error: unknown): void {
  if (error instanceof ServiceError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  const message = error instanceof Error ? error.message : 'Lỗi máy chủ nội bộ';
  res.status(500).json({ error: message });
}

router.get('/', (_req: Request, res: Response) => {
  try {
    const calendars = getAllCalendars();
    res.json(calendars);
  } catch (error) {
    handleError(res, error);
  }
});

router.get('/:id', (req: Request, res: Response) => {
  try {
    const calendar = getCalendarById(req.params.id);
    if (!calendar) {
      res.status(404).json({ error: 'Không tìm thấy lịch' });
      return;
    }
    res.json(calendar);
  } catch (error) {
    handleError(res, error);
  }
});

router.post('/', (req: Request, res: Response) => {
  try {
    const created = createCalendar(req.body as CreateCalendarInput);
    res.status(201).json(created);
  } catch (error) {
    handleError(res, error);
  }
});

router.put('/:id', (req: Request, res: Response) => {
  try {
    const updated = updateCalendar(req.params.id, req.body as UpdateCalendarInput);
    if (!updated) {
      res.status(404).json({ error: 'Không tìm thấy lịch' });
      return;
    }
    res.json(updated);
  } catch (error) {
    handleError(res, error);
  }
});

router.delete('/:id', (req: Request, res: Response) => {
  try {
    const deleted = deleteCalendar(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Không tìm thấy lịch' });
      return;
    }
    res.status(204).send();
  } catch (error) {
    handleError(res, error);
  }
});

export default router;
