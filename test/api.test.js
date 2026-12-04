// Request validation and error handling (no database needed)
import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';

const app = createApp({ getCpuStats: () => ({ percent: 1, limit: 70 }) });

const schedule = (body) => request(app).post('/api/messages/schedule').send(body);
const errorFields = (response) => response.body.details.map((detail) => detail.field).sort();

test('health', async () => {
  const { body } = await request(app).get('/api/health').expect(200);
  assert.equal(body.status, 'ok');
  assert.equal(body.cpu.limit, 70);
});

test('unknown route returns 404', async () => {
  const { body } = await request(app).get('/nope').expect(404);
  assert.equal(body.error, 'Route not found');
});

test('swagger docs are served', async () => {
  await request(app).get('/api-docs/').expect(200).expect('Content-Type', /html/);
  const { body } = await request(app).get('/api-docs.json').expect(200);
  assert.ok(body.paths['/api/upload']);
});

test('cpu-burn route is off by default', async () => {
  await request(app).get('/api/debug/cpu-burn').expect(404);
});

test('upload without a file returns 400', async () => {
  const { body } = await request(app).post('/api/upload').expect(400);
  assert.match(body.error, /form field named "file"/);
});

test('upload with a wrong file type returns 400', async () => {
  const { body } = await request(app).post('/api/upload').attach('file', Buffer.from('hello'), 'notes.txt').expect(400);
  assert.match(body.error, /Only \.csv, \.xlsx or \.xls/);
});

test('upload with a wrong field name returns 400', async () => {
  await request(app).post('/api/upload').attach('sheet', Buffer.from('a,b\n'), 'data.csv').expect(400);
});

test('search needs a username', async () => {
  const response = await request(app).get('/api/policies/search').expect(400);
  assert.deepEqual(errorFields(response), ['username']);
});

test('aggregate rejects limit over 200', async () => {
  const response = await request(app).get('/api/policies/aggregate?limit=1000').expect(400);
  assert.deepEqual(errorFields(response), ['limit']);
});

test('schedule reports all missing fields', async () => {
  const response = await schedule({}).expect(400);
  assert.deepEqual(errorFields(response), ['day', 'message', 'time']);
});

test('schedule needs a weekday, not a date', async () => {
  const response = await schedule({ message: 'hi', day: '2099-01-01', time: '10:00' }).expect(400);
  assert.deepEqual(errorFields(response), ['day']);
});

test('schedule rejects a bad time or time zone', async () => {
  assert.deepEqual(errorFields(await schedule({ message: 'hi', day: 'Monday', time: '25:00' })), ['time']);
  assert.deepEqual(errorFields(await schedule({ message: 'hi', day: 'Monday', time: '10:00', timeZone: 'Mars/Base' })), ['timeZone']);
});

test('stop schedule with a bad id returns 400', async () => {
  const response = await request(app).delete('/api/messages/schedule/not-an-id').expect(400);
  assert.deepEqual(errorFields(response), ['id']);
});

test('broken JSON returns 400', async () => {
  await request(app).post('/api/messages/schedule').set('Content-Type', 'application/json').send('{bad').expect(400);
});
