import { setInterval as interval } from 'node:timers/promises';
import { ScheduledMessage, Message } from '../models/index.js';
import { getNextRun } from '../utils/weeklySchedule.js';

const DUPLICATE_KEY_ERROR = 11000;
const MAX_PER_TICK = 100;

let abortController = null;
let isRunning = false;

// Insert this week's message, then move the schedule to next week.
// Safe to repeat after a crash: the unique index blocks a second insert for the same run,
// and the update only matches if the schedule was not moved already.
async function runSchedule(schedule, now) {
  const runAt = schedule.nextRunAt;

  let isInserted = true;
  try {
    await Message.create({ message: schedule.message, scheduledFor: runAt, scheduledMessageId: schedule._id });
  } catch (error) {
    if (error.code !== DUPLICATE_KEY_ERROR) throw error;
    isInserted = false;
  }

  // Counted from now, so weeks missed while the server was down are not sent in a burst
  const nextRunAt = getNextRun(schedule, now);
  await ScheduledMessage.updateOne(
    { _id: schedule._id, nextRunAt: runAt },
    { $set: { nextRunAt, lastRunAt: runAt }, $inc: { runCount: 1 } }
  );

  if (isInserted) console.log(`[scheduler] sent "${schedule.day} ${schedule.time}" message, next at ${nextRunAt.toISOString()}`);
}

export async function processDueSchedules(now = new Date()) {
  if (isRunning) return;
  isRunning = true;
  try {
    const dueSchedules = await ScheduledMessage.find({ active: true, nextRunAt: { $lte: now } })
      .sort({ nextRunAt: 1 })
      .limit(MAX_PER_TICK)
      .lean();

    for (const schedule of dueSchedules) {
      await runSchedule(schedule, now).catch((error) =>
        console.error(`[scheduler] schedule ${schedule._id} failed, will retry:`, error.message)
      );
    }
  } catch (error) {
    console.error('[scheduler]', error.message);
  } finally {
    isRunning = false;
  }
}

export async function startScheduler(intervalMs = 5000) {
  await Message.init(); // unique index must exist before the first insert
  abortController = new AbortController();
  await processDueSchedules();

  (async () => {
    try {
      for await (const _ of interval(intervalMs, null, { signal: abortController.signal, ref: false })) {
        await processDueSchedules();
      }
    } catch (error) {
      if (error.name !== 'AbortError') console.error('[scheduler] stopped:', error.message);
    }
  })();
}

export function stopScheduler() {
  abortController?.abort();
}
