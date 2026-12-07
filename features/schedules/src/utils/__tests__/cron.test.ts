import { expect, test } from 'vitest'
import { checkTimeZone, nextRun, parseCron } from '../cron.util'

const next = (expression: string, timeZone: string, after: string) => nextRun(parseCron(expression), timeZone, new Date(after))?.toISOString()

test('parses numbers, ranges, steps, lists and *', () => {
  const cron = parseCron('*/15 9-17 1,15 * 1-5')
  expect([...cron.minute]).toEqual([0, 15, 30, 45])
  expect([...cron.hour]).toEqual([9, 10, 11, 12, 13, 14, 15, 16, 17])
  expect([...cron.day]).toEqual([1, 15])
  expect(cron.month.size).toBe(12)
  expect([...parseCron('0 0 * * 7').weekday]).toEqual([0])
  expect([...parseCron('5-20/5 * * * *').minute]).toEqual([5, 10, 15, 20])
  expect([...parseCron('10/20 * * * *').minute]).toEqual([10, 30, 50])
})

test('refuses what it does not parse', () => {
  expect(() => parseCron('* * * *')).toThrow('five fields')
  expect(() => parseCron('60 * * * *')).toThrow('The minute field allows 0-59, not 60.')
  expect(() => parseCron('* * 0 * *')).toThrow('The day field allows 1-31')
  expect(() => parseCron('* * * JAN *')).toThrow("The month field has JAN, which isn't")
  expect(() => parseCron('*/0 * * * *')).toThrow()
  expect(() => parseCron('5-1 * * * *')).toThrow()
  expect(() => checkTimeZone('Mars/Olympus')).toThrow("Mars/Olympus isn't a time zone.")
  expect(() => checkTimeZone('Asia/Dhaka')).not.toThrow()
})

test('the next run is on the wall clock of the time zone', () => {
  expect(next('*/5 * * * *', 'UTC', '2026-12-06T10:02:30Z')).toBe('2026-12-06T10:05:00.000Z')
  expect(next('0 9 * * *', 'UTC', '2026-12-06T09:00:00Z')).toBe('2026-12-07T09:00:00.000Z')
  expect(next('0 9 * * *', 'Asia/Dhaka', '2026-12-06T00:00:00Z')).toBe('2026-12-06T03:00:00.000Z')
  expect(next('30 9 * * *', 'Asia/Kolkata', '2026-12-06T00:00:00Z')).toBe('2026-12-06T04:00:00.000Z')
  // Weekdays: 2026-12-06 is a Sunday.
  expect(next('0 8 * * 1-5', 'UTC', '2026-12-06T00:00:00Z')).toBe('2026-12-07T08:00:00.000Z')
  // A restricted day and weekday match either, as in cron: the 15th or any Friday.
  expect(next('0 0 15 * 5', 'UTC', '2026-12-06T00:00:00Z')).toBe('2026-12-11T00:00:00.000Z')
  expect(next('0 0 1 1 *', 'UTC', '2026-12-06T00:00:00Z')).toBe('2027-01-01T00:00:00.000Z')
  expect(next('0 0 29 2 *', 'UTC', '2026-12-06T00:00:00Z')).toBe('2028-02-29T00:00:00.000Z')
  expect(next('0 0 30 2 *', 'UTC', '2026-12-06T00:00:00Z')).toBeUndefined()
})

test('across a DST change the wall clock wins', () => {
  // Berlin moves from UTC+1 to UTC+2 on 2027-03-28 at 02:00.
  expect(next('0 9 * * *', 'Europe/Berlin', '2027-03-27T09:00:00Z')).toBe('2027-03-28T07:00:00.000Z')
  // A time the clocks skip doesn't run that day.
  expect(next('30 2 * * *', 'Europe/Berlin', '2027-03-27T02:00:00Z')).toBe('2027-03-29T00:30:00.000Z')
  // The day after a 23-hour day still starts at midnight.
  expect(next('0 0 * * 1', 'Europe/Berlin', '2027-03-28T00:30:00Z')).toBe('2027-03-28T22:00:00.000Z')
  // New York goes back an hour on 2027-11-07.
  expect(next('0 12 * * *', 'America/New_York', '2027-11-06T17:00:00Z')).toBe('2027-11-07T17:00:00.000Z')
})
