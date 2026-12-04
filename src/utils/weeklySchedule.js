// Temporal (built into Node 26) keeps the wall-clock time right across DST changes.

// Same order as Temporal's dayOfWeek: 1 = Monday ... 7 = Sunday
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

// "monday" / "Mon" -> "Monday"
export function parseDay(input) {
  const text = String(input ?? '').trim().toLowerCase();
  if (text.length < 3) return null;
  return WEEKDAYS.find((day) => day.toLowerCase() === text || day.slice(0, 3).toLowerCase() === text) ?? null;
}

// "9:30" -> "09:30"
export function parseTime(input) {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(input ?? '').trim());
  return match ? `${match[1].padStart(2, '0')}:${match[2]}` : null;
}

export function isTimeZone(name) {
  try {
    Temporal.Now.zonedDateTimeISO(name);
    return true;
  } catch {
    return false;
  }
}

// Prefer TZ as written: ICU would return the old alias "Asia/Calcutta" for "Asia/Kolkata"
export const getDefaultTimeZone = () => (isTimeZone(process.env.TZ) ? process.env.TZ : Temporal.Now.timeZoneId());

const toInstant = (date) => Temporal.Instant.fromEpochMilliseconds(new Date(date).getTime());

// Next time after `after` that is `day` at `time` in `timeZone`
export function getNextRun({ day, time, timeZone }, after = new Date()) {
  const from = toInstant(after);
  const today = from.toZonedDateTimeISO(timeZone);
  const [hour, minute] = time.split(':').map(Number);
  const daysToAdd = (WEEKDAYS.indexOf(day) + 1 - today.dayOfWeek + 7) % 7;

  let nextRun = today
    .toPlainDate()
    .add({ days: daysToAdd })
    .toZonedDateTime({ timeZone, plainTime: new Temporal.PlainTime(hour, minute) });

  if (Temporal.Instant.compare(nextRun.toInstant(), from) <= 0) nextRun = nextRun.add({ weeks: 1 });
  return new Date(nextRun.epochMilliseconds);
}

// e.g. "2026-12-07T09:30:00+05:30[Asia/Kolkata]"
export const formatInTimeZone = (date, timeZone) =>
  toInstant(date).toZonedDateTimeISO(timeZone).toString({ smallestUnit: 'second' });
