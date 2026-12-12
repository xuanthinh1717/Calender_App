import { Router, Request, Response } from 'express';
import { sendDiscordDm } from '../services/notifierService';
import { checkAndDispatchReminders } from '../services/reminderScheduler';

const router = Router();

router.post('/check', async (_req: Request, res: Response) => {
  try {
    const summary = await checkAndDispatchReminders();
    res.status(200).json(summary);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Lỗi máy chủ nội bộ';
    res.status(500).json({ error: message });
  }
});

router.post('/test', async (req: Request, res: Response) => {
  try {
    const body = req.body as { userId?: unknown } | undefined;
    const targetUserId =
      typeof body?.userId === 'string' && body.userId.trim() !== ''
        ? body.userId.trim()
        : undefined;

    const result = await sendDiscordDm(
      {
        content: '✅ Kết nối nhắc lịch DM từ Calendar & Event Tracker thành công!'
      },
      targetUserId
    );

    if (result.status === 'sent') {
      res.status(200).json({
        status: 'sent',
        message: 'Đã gửi tin nhắn DM kiểm tra tới Discord thành công!'
      });
      return;
    }

    if (result.status === 'skipped') {
      res.status(400).json({
        status: 'skipped',
        error: result.reason ?? 'Thiếu cấu hình DISCORD_BOT_TOKEN hoặc DISCORD_USER_ID'
      });
      return;
    }

    res.status(502).json({
      status: 'failed',
      error: result.reason ?? 'Không thể gửi tin nhắn DM tới Discord'
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Lỗi máy chủ nội bộ';
    res.status(500).json({ error: message });
  }
});

export default router;
