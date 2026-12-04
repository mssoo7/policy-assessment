import os from 'node:os';

// CPU % = CPU time used by this process / real time passed (same as `top`, 100% = one core).
export function startCpuMonitor({ intervalMs, onReading }) {
  let previousUsage = process.cpuUsage();
  let previousTime = process.hrtime.bigint();

  const timer = setInterval(() => {
    const usage = process.cpuUsage(previousUsage); // microseconds since last check
    const now = process.hrtime.bigint();
    const elapsedMicros = Number(now - previousTime) / 1000;

    previousUsage = process.cpuUsage();
    previousTime = now;

    onReading({
      percent: Math.round(((usage.user + usage.system) / elapsedMicros) * 1000) / 10,
      systemLoad1m: os.loadavg()[0],
      memoryMB: Math.round(process.memoryUsage.rss() / 1024 / 1024),
      at: new Date().toISOString(),
    });
  }, intervalMs);

  timer.unref();
  return () => clearInterval(timer);
}
