import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { ScheduledMessage, Message } from '../models/index.js';
import { validate } from '../middleware/validate.js';
import { HttpError } from '../utils/httpError.js';
import {
  WEEKDAYS,
  parseDay,
  parseTime,
  isTimeZone,
  getDefaultTimeZone,
  getNextRun,
  formatInTimeZone,
} from '../utils/weeklySchedule.js';

const router = Router();

// Runs a parser inside zod and reports `errorMessage` when it returns null
const parsedWith = (parser, errorMessage) => (value, ctx) => {
  const parsed = parser(value);
  if (parsed === null) ctx.addIssue({ code: 'custom', message: errorMessage });
  return parsed ?? z.NEVER;
};

const objectId = (name) => z.string().refine(mongoose.isValidObjectId, `${name} is not a valid id`);

const createScheduleSchema = z.object({
  message: z.string({ error: 'message is required' }).trim().min(1, 'message is required').max(5000),
  day: z.string({ error: 'day is required' }).transform(parsedWith(parseDay, `day must be one of: ${WEEKDAYS.join(', ')}`)),
  time: z.string({ error: 'time is required' }).transform(parsedWith(parseTime, 'time must be HH:mm, e.g. 09:30')),
  timeZone: z.string().trim().refine(isTimeZone, 'timeZone must be like Asia/Kolkata').optional(),
});

const scheduleIdSchema = z.object({ id: objectId('id') });

const listMessagesSchema = z.object({
  scheduleId: objectId('scheduleId').optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});

const formatSchedule = (schedule) => ({
  id: schedule._id,
  message: schedule.message,
  day: schedule.day,
  time: schedule.time,
  timeZone: schedule.timeZone,
  active: schedule.active,
  nextRunAt: schedule.active ? schedule.nextRunAt : null,
  nextRunAtLocal: schedule.active ? formatInTimeZone(schedule.nextRunAt, schedule.timeZone) : null,
  lastRunAt: schedule.lastRunAt ?? null,
  runCount: schedule.runCount,
  createdAt: schedule.createdAt,
});

router.post('/schedule', validate('body', createScheduleSchema), async (req, res) => {
  const { message, day, time, timeZone = getDefaultTimeZone() } = req.valid.body;
  const nextRunAt = getNextRun({ day, time, timeZone });

  const schedule = await ScheduledMessage.create({ message, day, time, timeZone, nextRunAt });
  res.status(201).json({ message: 'Message scheduled', schedule: formatSchedule(schedule) });
});

router.get('/scheduled', async (req, res) => {
  const schedules = await ScheduledMessage.find().sort({ active: -1, nextRunAt: 1 }).lean();
  res.json(schedules.map(formatSchedule));
});

router.delete('/schedule/:id', validate('params', scheduleIdSchema), async (req, res) => {
  const schedule = await ScheduledMessage.findByIdAndUpdate(
    req.valid.params.id,
    { $set: { active: false } },
    { returnDocument: 'after' }
  ).lean();

  if (!schedule) throw new HttpError(404, 'Schedule not found');
  res.json({ message: 'Schedule stopped', schedule: formatSchedule(schedule) });
});

router.get('/', validate('query', listMessagesSchema), async (req, res) => {
  const { scheduleId, limit } = req.valid.query;
  const filter = scheduleId ? { scheduledMessageId: scheduleId } : {};
  res.json(await Message.find(filter).sort({ createdAt: -1 }).limit(limit).lean());
});

export default router;
