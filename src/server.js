import mongoose from 'mongoose';
import { config } from './config/env.js';
import { connectDB } from './config/db.js';
import { createApp } from './app.js';
import { startCpuMonitor } from './services/cpuMonitor.js';
import { startScheduler, stopScheduler } from './services/scheduler.js';

const { limitPercent, checkIntervalMs, breachCount } = config.cpu;

let latestCpu = null;
let readingsOverLimit = 0;
let server;
let isShuttingDown = false;

// Finish open requests, close MongoDB, exit. The supervisor kills us after 10s if this hangs.
async function shutdown() {
  if (isShuttingDown) return;
  isShuttingDown = true;
  stopScheduler();
  if (server) await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect().catch(() => {});
  process.exit(0);
}

process.on('message', (message) => message?.type === 'shutdown' && shutdown());
// The supervisor handles Ctrl+C / docker stop and then sends "shutdown"
process.on('SIGINT', () => {});
process.on('SIGTERM', () => {});

function onCpuReading(reading) {
  latestCpu = reading;
  readingsOverLimit = reading.percent >= limitPercent ? readingsOverLimit + 1 : 0;

  if (config.logCpu || readingsOverLimit) console.log(`[cpu ${process.pid}] ${reading.percent}%`);

  if (readingsOverLimit >= breachCount) {
    readingsOverLimit = 0;
    process.send({ type: 'cpu-limit', percent: reading.percent });
  }
}

try {
  await connectDB(config.mongoUri);
  console.log(`[server ${process.pid}] MongoDB connected`);

  startCpuMonitor({ intervalMs: checkIntervalMs, onReading: onCpuReading });
  await startScheduler(config.schedulerIntervalMs);

  const app = createApp({ getCpuStats: () => ({ ...latestCpu, limit: limitPercent }) });
  server = app.listen(config.port, () => console.log(`[server ${process.pid}] listening on http://localhost:${config.port}`));
} catch (error) {
  console.error(`[server ${process.pid}] failed to start:`, error.message);
  process.exit(1);
}
