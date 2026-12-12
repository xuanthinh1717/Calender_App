import express, { Request, Response } from 'express';
import cors from 'cors';
import calendarsRouter from './routes/calendars';
import eventsRouter from './routes/events';
import attendeesRouter from './routes/attendees';
import notificationsRouter from './routes/notifications';
import remindersRouter from './routes/reminders';

const app = express();

app.use(cors());
app.use(express.json());

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    accessMode: 'FULL_ACCESS_NO_AUTH',
    timestamp: new Date().toISOString()
  });
});

app.use('/api/calendars', calendarsRouter);
app.use('/api/events', eventsRouter);
app.use('/api/attendees', attendeesRouter);
app.use('/api/notifications', notificationsRouter);
app.use('/api/reminders', remindersRouter);

if (require.main === module) {
  const port = Number(process.env.PORT) || 4000;
  app.listen(port, () => {
    console.log(`[Backend] Calendar API Server running at http://localhost:${port}`);
  });
}

export default app;
