import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';

// Small limits so the tests hit them quickly; each test gets its own app (own counters)
const appWithLimits = () => createApp({ rateLimits: { api: 3, upload: 1, schedule: 1 } });

test('returns 429 after the overall limit', async () => {
  const app = appWithLimits();
  for (let i = 0; i < 3; i++) await request(app).get('/api/policies/search').expect(400);

  const { body, headers } = await request(app).get('/api/policies/search').expect(429);
  assert.equal(body.error, 'Too many requests, please try again later');
  assert.ok(headers.ratelimit);
  assert.ok(headers['ratelimit-policy']);
});

test('upload has its own lower limit', async () => {
  const app = appWithLimits();
  await request(app).post('/api/upload').expect(400);
  await request(app).post('/api/upload').expect(429);
  await request(app).get('/api/policies/search').expect(400); // other routes still work
});

test('creating schedules has its own limit', async () => {
  const app = appWithLimits();
  await request(app).post('/api/messages/schedule').send({}).expect(400);
  await request(app).post('/api/messages/schedule').send({}).expect(429);
});

test('health and docs are not limited', async () => {
  const app = appWithLimits();
  for (let i = 0; i < 5; i++) {
    await request(app).get('/api/health').expect(200);
    await request(app).get('/api-docs.json').expect(200);
  }
});
