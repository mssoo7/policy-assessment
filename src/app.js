import express from 'express';
import swaggerUi from 'swagger-ui-express';
import openApiSpec from './docs/openapi.js';
import uploadRoutes from './routes/upload.js';
import policyRoutes from './routes/policies.js';
import messageRoutes from './routes/messages.js';
import { config } from './config/env.js';
import { limitPerMinute } from './middleware/rateLimit.js';

function burnCpu(seconds) {
  const endAt = Date.now() + seconds * 1000;
  const burnSlice = () => {
    const sliceEnd = Date.now() + 200;
    while (Date.now() < sliceEnd) Math.sqrt(Math.random());
    if (Date.now() < endAt) setImmediate(burnSlice); // let the CPU monitor timer run in between
  };
  burnSlice();
}

export function createApp({ getCpuStats, rateLimits = config.rateLimits } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));

  app.get('/api-docs.json', (req, res) => res.json(openApiSpec));
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

  // Not rate limited, so monitoring can always reach it
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', pid: process.pid, uptimeSec: Math.round(process.uptime()), cpu: getCpuStats?.() });
  });

  app.use('/api', limitPerMinute(rateLimits.api));
  app.post('/api/upload', limitPerMinute(rateLimits.upload));
  app.post('/api/messages/schedule', limitPerMinute(rateLimits.schedule));

  app.use('/api/upload', uploadRoutes);
  app.use('/api/policies', policyRoutes);
  app.use('/api/messages', messageRoutes);

  // Only for testing the CPU restart; off unless ENABLE_CPU_TEST=true
  if (config.enableCpuTest) {
    app.get('/api/debug/cpu-burn', (req, res) => {
      const seconds = Math.min(Math.max(Number(req.query.seconds) || 10, 1), 60);
      res.json({ message: `Burning CPU for ${seconds}s on pid ${process.pid}` });
      burnCpu(seconds);
    });
  }

  app.use((req, res) => res.status(404).json({ error: 'Route not found' }));

  app.use((error, req, res, _next) => {
    const status = error.status ?? error.statusCode ?? 500;

    if (status >= 500) {
      console.error(`[error] ${req.method} ${req.originalUrl}`, error);
      return res.status(status).json({ error: 'Internal server error' });
    }

    const body = { error: error.expose === false ? 'Bad request' : error.message };
    if (error.details) body.details = error.details;
    res.status(status).json(body);
  });

  return app;
}
