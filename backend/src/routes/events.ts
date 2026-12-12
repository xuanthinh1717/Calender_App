import { Router, Request, Response } from 'express';
import {
  createEvent,
  deleteEvent,
  getAllEvents,
  getEventById,
  updateEvent
} from '../services/eventService';
import { ServiceError } from '../types/errors';
import { CreateEventInput, UpdateEventInput } from '../types/models';

const router = Router();

function handleError(res: Response, error: unknown): void {
  if (error instanceof ServiceError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  const message = error instanceof Error ? error.message : 'Lỗi máy chủ nội bộ';
  res.status(500).json({ error: message });
}

router.get('/', (req: Request, res: Response) => {
  try {
    const calendarId = typeof req.query.calendarId === 'string' ? req.query.calendarId : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;

    const events = getAllEvents({ calendarId, category, search });
    res.json(events);
  } catch (error) {
    handleError(res, error);
  }
});

router.get('/:id', (req: Request, res: Response) => {
  try {
    const event = getEventById(req.params.id);
    if (!event) {
      res.status(404).json({ error: 'Không tìm thấy sự kiện' });
      return;
    }
    res.json(event);
  } catch (error) {
    handleError(res, error);
  }
});

router.post('/', (req: Request, res: Response) => {
  try {
    const created = createEvent(req.body as CreateEventInput);
    res.status(201).json(created);
  } catch (error) {
    handleError(res, error);
  }
});

router.put('/:id', (req: Request, res: Response) => {
  try {
    const updated = updateEvent(req.params.id, req.body as UpdateEventInput);
    if (!updated) {
      res.status(404).json({ error: 'Không tìm thấy sự kiện' });
      return;
    }
    res.json(updated);
  } catch (error) {
    handleError(res, error);
  }
});

router.delete('/:id', (req: Request, res: Response) => {
  try {
    const deleted = deleteEvent(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Không tìm thấy sự kiện' });
      return;
    }
    res.status(204).send();
  } catch (error) {
    handleError(res, error);
  }
});

export default router;
