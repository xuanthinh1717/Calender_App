import { loadEnv } from './utils/env';
import app from './app';
import {
  startReminderScheduler,
  stopReminderScheduler
} from './services/reminderScheduler';

loadEnv();

const PORT = Number(process.env.PORT) || 4000;

const server = app.listen(PORT, () => {
  console.log(`[Backend] Calendar API Server running at http://localhost:${PORT}`);
  startReminderScheduler();
});

function handleShutdown(signal: string): void {
  console.log(`[Backend] Received ${signal}, shutting down gracefully...`);
  stopReminderScheduler();
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGINT', () => handleShutdown('SIGINT'));
process.on('SIGTERM', () => handleShutdown('SIGTERM'));
