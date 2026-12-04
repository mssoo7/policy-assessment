import cluster from 'node:cluster';
import { config } from './config/env.js';

const { limitPercent, checkIntervalMs, breachCount } = config.cpu;
const FORCE_KILL_AFTER_MS = 10_000;

let restartCount = 0;
let isRestarting = false;
let isStopping = false;

function startServer() {
  const worker = cluster.fork();
  worker.on('message', (message) => {
    if (message?.type === 'cpu-limit' && !isRestarting && !isStopping) restartServer(worker, message.percent);
  });
  return worker;
}

// Start the new server first and stop the old one only when the new one is listening,
// so requests are served the whole time.
function restartServer(oldWorker, cpuPercent) {
  isRestarting = true;
  restartCount += 1;
  console.warn(`[supervisor] worker ${oldWorker.process.pid} at ${cpuPercent}% CPU - restart #${restartCount}`);

  const newWorker = startServer();
  newWorker.isReplacement = true;

  const onFailedStart = () => {
    console.error(`[supervisor] new worker ${newWorker.process.pid} failed to start, keeping ${oldWorker.process.pid}`);
    isRestarting = false;
  };
  newWorker.once('exit', onFailedStart);

  newWorker.once('listening', () => {
    newWorker.off('exit', onFailedStart);
    newWorker.isReplacement = false;
    oldWorker.send({ type: 'shutdown' });
    setTimeout(() => !oldWorker.isDead() && oldWorker.process.kill('SIGKILL'), FORCE_KILL_AFTER_MS).unref();
    isRestarting = false;
  });
}

cluster.on('exit', (worker, code, signal) => {
  if (isStopping || worker.exitedAfterDisconnect || code === 0 || worker.isReplacement) return;
  console.error(`[supervisor] worker ${worker.process.pid} crashed (${signal ?? code}), starting a new one`);
  setTimeout(startServer, 1000);
});

function stop(signal) {
  if (isStopping) return;
  isStopping = true;
  console.log(`[supervisor] ${signal} received, shutting down`);

  const workers = Object.values(cluster.workers ?? {});
  if (!workers.length) process.exit(0);

  let running = workers.length;
  cluster.on('exit', () => --running === 0 && process.exit(0));
  workers.forEach((worker) => worker.send({ type: 'shutdown' }));
  setTimeout(() => process.exit(0), FORCE_KILL_AFTER_MS).unref();
}

process.on('SIGTERM', () => stop('SIGTERM'));
process.on('SIGINT', () => stop('SIGINT'));

console.log(`[supervisor] pid ${process.pid}, restart at ${limitPercent}% CPU (${breachCount} checks, every ${checkIntervalMs}ms)`);
startServer();
