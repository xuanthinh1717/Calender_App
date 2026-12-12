import { Router, Request, Response } from 'express';
import {
  createNotification,
  deleteNotification,
  getAllNotifications,
  markAllNotificationsRead,
  markNotificationRead
} from '../services/notificationService';
import { ServiceError } from '../types/errors';
import { CreateNotificationInput } from '../types/models';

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
    const notifications = getAllNotifications();
    res.json(notifications);
  } catch (error) {
    handleError(res, error);
  }
});

router.post('/', (req: Request, res: Response) => {
  try {
    const created = createNotification(req.body as CreateNotificationInput);
    res.status(201).json(created);
  } catch (error) {
    handleError(res, error);
  }
});

// Must be declared before /:id/read so Express does not match "read-all" as :id
router.patch('/read-all', (_req: Request, res: Response) => {
  try {
    const updated = markAllNotificationsRead();
    res.json(updated);
  } catch (error) {
    handleError(res, error);
  }
});

router.patch('/:id/read', (req: Request, res: Response) => {
  try {
    const body = req.body as { isRead?: unknown } | undefined;
    const isRead = typeof body?.isRead === 'boolean' ? body.isRead : true;
    const updated = markNotificationRead(req.params.id, isRead);
    if (!updated) {
      res.status(404).json({ error: 'Không tìm thấy thông báo' });
      return;
    }
    res.json(updated);
  } catch (error) {
    handleError(res, error);
  }
});

router.delete('/:id', (req: Request, res: Response) => {
  try {
    const deleted = deleteNotification(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Không tìm thấy thông báo' });
      return;
    }
    res.status(204).send();
  } catch (error) {
    handleError(res, error);
  }
});

export default router;
