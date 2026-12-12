import { Router, Request, Response } from 'express';
import {
  createAttendee,
  deleteAttendee,
  getAttendees,
  updateAttendeeStatus
} from '../services/attendeeService';
import { ServiceError } from '../types/errors';
import { AttendeeStatus, CreateAttendeeInput } from '../types/models';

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
    const eventId = typeof req.query.eventId === 'string' ? req.query.eventId : undefined;
    const attendees = getAttendees(eventId);
    res.json(attendees);
  } catch (error) {
    handleError(res, error);
  }
});

router.post('/', (req: Request, res: Response) => {
  try {
    const created = createAttendee(req.body as CreateAttendeeInput);
    res.status(201).json(created);
  } catch (error) {
    handleError(res, error);
  }
});

router.patch('/:id', (req: Request, res: Response) => {
  try {
    const body = req.body as { status?: AttendeeStatus };
    const updated = updateAttendeeStatus(req.params.id, body.status as AttendeeStatus);
    if (!updated) {
      res.status(404).json({ error: 'Không tìm thấy người tham dự' });
      return;
    }
    res.json(updated);
  } catch (error) {
    handleError(res, error);
  }
});

router.delete('/:id', (req: Request, res: Response) => {
  try {
    const deleted = deleteAttendee(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Không tìm thấy người tham dự' });
      return;
    }
    res.status(204).send();
  } catch (error) {
    handleError(res, error);
  }
});

export default router;
