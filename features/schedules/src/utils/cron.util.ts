/** A parsed cron expression: the allowed values of each field. */
export type Cron = { minute: Set<number>; hour: Set<number>; day: Set<number>; month: Set<number>; weekday: Set<number>; anyDay: boolean; anyWeekday: boolean }

const FIELDS = [
  ['minute', 0, 59],
  ['hour', 0, 23],
  ['day', 1, 31],
  ['month', 1, 12],
  ['weekday', 0, 7],
] as const

/**
 * Parses a five-field cron expression (minute hour day month weekday) with `*`, numbers, `a-b` ranges,
 * `/n` steps and `,` lists; weekday 0 and 7 are Sunday. Throws on anything else.
 * ponytail: no month or day names and no `L`/`W`/`#`; add them when users ask.
 */
export function parseCron(expression: string): Cron {
  const parts = expression.trim().split(/\s+/)
  if (parts.length !== 5) throw new Error('A cron expression has five fields: minute hour day month weekday.')
  const [minute, hour, day, month, weekday] = FIELDS.map(([name, min, max], i) => {
    const values = new Set<number>()
    for (const item of parts[i]!.split(',')) {
      const match = item.match(/^(\*|(\d+)(?:-(\d+))?)(?:\/(\d+))?$/)
      if (!match) throw new Error(`The ${name} field has ${item}, which isn't a number, range, step or *.`)
      const from = match[1] === '*' ? min : Number(match[2])
      const to = match[1] === '*' ? max : match[3] !== undefined ? Number(match[3]) : match[4] ? max : from
      const step = Number(match[4] ?? 1)
      if (from < min || to > max || from > to || step < 1) throw new Error(`The ${name} field allows ${min}-${max}, not ${item}.`)
      for (let v = from; v <= to; v += step) values.add(v)
    }
    return values
  }) as [Set<number>, Set<number>, Set<number>, Set<number>, Set<number>]
  if (weekday.delete(7)) weekday.add(0)
  return { minute, hour, day, month, weekday, anyDay: parts[2] === '*', anyWeekday: parts[4] === '*' }
}

/** Throws unless `timeZone` is an IANA time zone, such as Europe/Berlin or UTC. */
export function checkTimeZone(timeZone: string) {
  try {
    Intl.DateTimeFormat('en-US', { timeZone })
  } catch {
    throw new Error(`${timeZone} isn't a time zone. Use an IANA name, such as Europe/Berlin or UTC.`)
  }
}

const MINUTE = 60_000
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/**
 * The first minute after `after` that matches `cron` on the wall clock of `timeZone`, or undefined when
 * none comes within five years (a February 30th). As cron does, a restricted day and weekday match either.
 * ponytail: steps through UTC minutes, so a time the clocks skip at a DST change doesn't run, and one they
 * repeat runs twice.
 */
export function nextRun(cron: Cron, timeZone: string, after: Date) {
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    month: 'numeric',
    day: 'numeric',
    weekday: 'short',
    hour: 'numeric',
    minute: 'numeric',
  })
  const end = after.getTime() + 5 * 366 * 1440 * MINUTE
  for (let t = Math.floor(after.getTime() / MINUTE) * MINUTE + MINUTE; t < end;) {
    const p = Object.fromEntries(format.formatToParts(t).map((part) => [part.type, part.value]))
    const [month, day, hour, minute] = [p.month, p.day, p.hour, p.minute].map(Number) as [number, number, number, number]
    const weekday = WEEKDAYS.indexOf(p.weekday!)
    const dayOk = cron.anyDay || cron.anyWeekday ? cron.day.has(day) && cron.weekday.has(weekday) : cron.day.has(day) || cron.weekday.has(weekday)
    // Skip a day or hour that can't match, so a yearly schedule takes thousands of steps, not millions. The day
    // skip stops an hour short of midnight, since a day the clocks change on is 23 or 25 hours long.
    if (!cron.month.has(month) || !dayOk) t += Math.max(60 - minute, 1380 - hour * 60 - minute) * MINUTE
    else if (!cron.hour.has(hour)) t += (60 - minute) * MINUTE
    else if (!cron.minute.has(minute)) t += MINUTE
    else return new Date(t)
  }
  return undefined
}
