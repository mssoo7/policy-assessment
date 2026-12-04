const readNumber = (name, fallback) => {
  const value = Number(process.env[name]);
  return value > 0 ? value : fallback;
};

export const config = {
  port: readNumber('PORT', 3000),
  mongoUri: process.env.MONGO_URI,
  cpu: {
    limitPercent: readNumber('CPU_LIMIT_PERCENT', 70),
    checkIntervalMs: readNumber('CPU_CHECK_INTERVAL_MS', 2000),
    breachCount: readNumber('CPU_BREACH_COUNT', 3),
  },
  schedulerIntervalMs: readNumber('SCHEDULER_INTERVAL_MS', 5000),
  // requests per minute per IP
  rateLimits: {
    api: readNumber('RATE_LIMIT_PER_MINUTE', 100),
    upload: readNumber('UPLOAD_LIMIT_PER_MINUTE', 5),
    schedule: readNumber('SCHEDULE_LIMIT_PER_MINUTE', 20),
  },
  enableCpuTest: process.env.ENABLE_CPU_TEST === 'true',
  logCpu: process.env.LOG_CPU === 'true',
};
