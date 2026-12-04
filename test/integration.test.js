// Needs a real MongoDB: runs only when TEST_MONGO_URI is set (docker compose run --rm tests).
import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import * as models from '../src/models/index.js';
import { processDueSchedules } from '../src/services/scheduler.js';
import { createApp } from '../src/app.js';

const { User, Policy, Carrier, ScheduledMessage, Message } = models;

const mongoUri = process.env.TEST_MONGO_URI;
const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const CSV = [
  'agent,userType,policy_mode,policy_number,premium_amount,policy_type,company_name,category_name,policy_start_date,policy_end_date,account_name,email,gender,firstname,phone,address,state,zip,dob',
  'Alex Watson,Active Client,12,P-1,1000.50,Single,"The Bond Exchange, Inc.",Commercial Auto,11/02/2018,11/02/2019,Lura Lucca & Owen Dodson,madler@yahoo.ca,Female,Lura Lucca,8677356559,170 MATTHEWS STREET,MO,03110,05/30/1977',
  'Alex Watson,Active Client,12,P-2,500.25,Single,Integon Gen Ins Corp,General Liability,01/01/2019,01/01/2020,Lura Lucca & Owen Dodson,madler@yahoo.ca,Female,Lura Lucca,8677356559,170 MATTHEWS STREET,MO,03110,05/30/1977',
  'Brad Lee,Active Client,6,P-3,200,Package,Integon Gen Ins Corp,Commercial Auto,03/15/2020,03/15/2021,Sam Account,madler@yahoo.ca,Male,Sam Hill,555,1 Main St,NY,10001,01/01/1980',
  'Brad Lee,Active Client,6,,200,Package,Integon Gen Ins Corp,Commercial Auto,03/15/2020,03/15/2021,Bad Row,x@y.z,Male,No Policy,555,1 Main St,NY,10001,01/01/1980',
].join('\n');

const uploadCsv = (app) => request(app).post('/api/upload').attach('file', Buffer.from(CSV), 'sheet.csv').expect(201);

// Monday 09:30 schedule that is already due
const createDueSchedule = (message, msAgo = 1000) =>
  ScheduledMessage.create({
    message,
    day: 'Monday',
    time: '09:30',
    timeZone: 'Asia/Kolkata',
    nextRunAt: new Date(Date.now() - msAgo),
  });

const countMessages = (schedule) => Message.countDocuments({ scheduledMessageId: schedule._id });
const reload = (schedule) => ScheduledMessage.findById(schedule._id).lean();

test.describe('with MongoDB', { skip: !mongoUri && 'TEST_MONGO_URI is not set', concurrency: false }, () => {
  let app;

  test.before(async () => {
    process.env.MONGO_URI = mongoUri; // used by the import worker
    await mongoose.connect(mongoUri);
    await mongoose.connection.dropDatabase();
    await Promise.all(Object.values(models).map((Model) => Model.init()));
    app = createApp();
  });

  test.after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  test('upload imports valid rows and skips invalid ones', async () => {
    const { body } = await uploadCsv(app);

    assert.equal(body.rowsInFile, 4);
    assert.equal(body.rowsImported, 3);
    assert.deepEqual(body.skipped, [{ line: 5, missing: ['policy_number'] }]);
    assert.deepEqual(body.collections, {
      agents: 2,
      lobs: 2,
      carriers: 2,
      users: 2,
      accounts: 2,
      policiesInserted: 3,
      policiesUpdated: 0,
    });

    assert.ok(await Carrier.findOne({ companyName: 'The Bond Exchange, Inc.' }));
    const user = await User.findOne({ firstName: 'Lura Lucca' }).lean();
    assert.equal(user.dob.toISOString(), '1977-05-30T00:00:00.000Z');
    assert.equal(user.zipCode, '03110');
  });

  test('uploading the same file again does not duplicate', async () => {
    const { body } = await uploadCsv(app);
    assert.equal(body.collections.policiesInserted, 0);
    assert.equal(await Policy.countDocuments(), 3);
    assert.equal(await User.countDocuments(), 2);
  });

  test('search by partial name', async () => {
    const { body } = await request(app).get('/api/policies/search?username=lura').expect(200);
    const [result] = body.results;

    assert.equal(body.count, 1);
    assert.deepEqual(result.accounts, ['Lura Lucca & Owen Dodson']);
    assert.deepEqual(result.policies.map((policy) => policy.policyNumber).sort(), ['P-1', 'P-2']);
  });

  test('search returns 404 when nothing matches (regex characters are literal)', async () => {
    await request(app).get('/api/policies/search?username=zzz').expect(404);
    await request(app).get('/api/policies/search?username=.*').expect(404);
  });

  test('aggregate per user', async () => {
    const { body } = await request(app).get('/api/policies/aggregate').expect(200);
    const [lura] = body.data;

    assert.equal(body.totalUsers, 2);
    assert.equal(lura.firstName, 'Lura Lucca');
    assert.equal(lura.totalPolicies, 2);
    assert.equal(lura.totalPremium, 1500.75);
    assert.deepEqual(lura.categories.toSorted(), ['Commercial Auto', 'General Liability']);

    const filtered = await request(app).get('/api/policies/aggregate?username=sam').expect(200);
    assert.equal(filtered.body.totalUsers, 1);
  });

  test('create a weekly schedule', async () => {
    const { body } = await request(app)
      .post('/api/messages/schedule')
      .send({ message: 'Weekly reminder', day: 'monday', time: '9:30', timeZone: 'Asia/Kolkata' })
      .expect(201);

    assert.equal(body.schedule.day, 'Monday');
    assert.equal(body.schedule.time, '09:30');
    assert.equal(body.schedule.runCount, 0);
    assert.match(body.schedule.nextRunAtLocal, /T09:30:00\+05:30\[Asia\/Kolkata\]$/);
    assert.equal(Temporal.ZonedDateTime.from(body.schedule.nextRunAtLocal).dayOfWeek, 1);
  });

  test('one message per week', async () => {
    const schedule = await createDueSchedule('every week');

    await processDueSchedules();
    await processDueSchedules();
    let saved = await reload(schedule);
    assert.equal(await countMessages(schedule), 1);
    assert.equal(saved.runCount, 1);
    assert.ok(saved.nextRunAt > new Date());

    const secondRun = saved.nextRunAt;
    await processDueSchedules(new Date(secondRun.getTime() + 1000));
    saved = await reload(schedule);
    assert.equal(await countMessages(schedule), 2);
    assert.equal(saved.runCount, 2);
    assert.equal(saved.nextRunAt - secondRun, ONE_WEEK_MS);
  });

  test('filter messages by schedule', async () => {
    const schedule = await createDueSchedule('filtered');
    await processDueSchedules();

    const { body } = await request(app).get(`/api/messages?scheduleId=${schedule._id}`).expect(200);
    assert.deepEqual(body.map((message) => message.message), ['filtered']);
  });

  test('retry after a crash does not insert twice', async () => {
    const schedule = await createDueSchedule('retry');
    // crashed after inserting the message, before moving the schedule
    await Message.create({ message: 'retry', scheduledFor: schedule.nextRunAt, scheduledMessageId: schedule._id });

    await processDueSchedules();

    assert.equal(await countMessages(schedule), 1);
    assert.equal((await reload(schedule)).runCount, 1);
  });

  test('missed weeks send one message, not many', async () => {
    const schedule = await createDueSchedule('missed', 3 * ONE_WEEK_MS);
    await processDueSchedules();

    assert.equal(await countMessages(schedule), 1);
    assert.ok((await reload(schedule)).nextRunAt > new Date());
  });

  test('stopped schedule sends nothing', async () => {
    const schedule = await createDueSchedule('stop me');
    const { body } = await request(app).delete(`/api/messages/schedule/${schedule._id}`).expect(200);
    assert.equal(body.schedule.active, false);

    await processDueSchedules();
    assert.equal(await countMessages(schedule), 0);
  });

  test('stop unknown schedule returns 404', async () => {
    await request(app).delete(`/api/messages/schedule/${new mongoose.Types.ObjectId()}`).expect(404);
  });
});
