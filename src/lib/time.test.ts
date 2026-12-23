import { describe, expect, it } from 'vitest'
import { ageAt, birthday, birthdayOpenAt, formatCountdown, formatWait, presetOpenAt } from './time'

const DAY = 86_400_000

describe('formatCountdown', () => {
  it('says open when the time has passed', () => {
    expect(formatCountdown(0)).toBe('Open now')
    expect(formatCountdown(-5)).toBe('Open now')
  })
  it('shows a ticking clock under a day', () => {
    expect(formatCountdown(42_000)).toBe('00:00:42')
    expect(formatCountdown(3_723_000)).toBe('01:02:03')
  })
  it('shows days and a clock under a month', () => {
    expect(formatCountdown(2 * DAY + 4 * 3_600_000 + 5 * 60_000 + 6_000)).toBe('2 days 04:05:06')
    expect(formatCountdown(DAY + 1000)).toBe('1 day 00:00:01')
  })
  it('shows calendar years and days for long locks', () => {
    const from = Date.UTC(2026, 11, 19, 12)
    expect(formatCountdown(Date.UTC(2029, 11, 19, 12) + 14 * DAY + 5000 - from, from)).toBe('3 years, 14 days')
    expect(formatCountdown(365 * DAY + 1000, from)).toBe('1 year, 0 days')
    expect(formatCountdown(40 * DAY, from)).toBe('40 days')
  })
  it('does not count a leap day as an extra day', () => {
    const from = Date.UTC(2026, 11, 19, 12)
    expect(formatCountdown(Date.UTC(2031, 11, 19, 12) - from, from)).toBe('5 years, 0 days')
    expect(formatCountdown(Date.UTC(2041, 3, 2, 7) - from, from)).toBe('14 years, 103 days')
  })
  it('rounds partial seconds up so a lock never shows 00:00:00 early', () => {
    expect(formatCountdown(1)).toBe('00:00:01')
  })
})

describe('presetOpenAt', () => {
  const now = new Date('2026-12-19T12:00:00Z')
  it('adds the preset span to the server time', () => {
    expect(presetOpenAt('minute', now).toISOString()).toBe('2026-12-19T12:01:00.000Z')
    expect(presetOpenAt('week', now).toISOString()).toBe('2026-12-26T12:00:00.000Z')
    expect(presetOpenAt('year', now).toISOString()).toBe('2027-12-19T12:00:00.000Z')
    expect(presetOpenAt('fiveYears', now).toISOString()).toBe('2031-12-19T12:00:00.000Z')
  })
})

describe('birthdayOpenAt', () => {
  const now = new Date('2026-12-19T12:00:00Z')
  // Local fields: the letter opens at 07:00 on the birthday in the writer's own time zone, whatever it is.
  const local = (d: Date | null) => d && [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()]
  it('opens on the local morning of the birthday at that age', () => {
    expect(local(birthdayOpenAt('2023-04-02', 18, now))).toEqual([2041, 4, 2, 7, 0])
    expect(local(birthdayOpenAt('2023-12-02', 18, now))).toEqual([2041, 12, 2, 7, 0])
  })
  it('moves 29 February to 1 March in a common year', () => {
    expect(local(birthdayOpenAt('2024-02-29', 3, now))).toEqual([2027, 3, 1, 7, 0])
  })
  it('refuses an age already reached, a bad date or a silly age', () => {
    expect(birthdayOpenAt('2000-01-01', 18, now)).toBeNull()
    expect(birthdayOpenAt('not a date', 18, now)).toBeNull()
    expect(birthdayOpenAt('2023-04-02', 0, now)).toBeNull()
    expect(birthdayOpenAt('2023-04-02', 151, now)).toBeNull()
  })
})

describe('ageAt', () => {
  // 07:00 UTC on the 18th birthday of somebody born on 2 April 2023.
  const opens = '2041-04-02T07:00:00Z'
  it('counts full years, and the birthday itself already counts, from midnight', () => {
    expect(ageAt(opens, Date.UTC(2026, 3, 1, 23, 59))).toBe(2)
    expect(ageAt(opens, Date.UTC(2026, 3, 2, 0, 0))).toBe(3)
    expect(ageAt(opens, Date.UTC(2027, 3, 1, 12))).toBe(3)
    expect(ageAt(opens, Date.UTC(2041, 3, 1, 12))).toBe(17)
    expect(ageAt(opens, Date.UTC(2041, 3, 2, 6))).toBe(18)
  })
  it('turns 29 February back to the 28th, like Postgres', () => {
    // Born on 1 March 2026 in Tokyo: the 18th birthday begins on 29 February 2044 in UTC.
    expect(ageAt('2044-02-29T22:00:00Z', Date.UTC(2031, 1, 28, 14))).toBe(4)
    expect(ageAt('2044-02-29T22:00:00Z', Date.UTC(2031, 1, 28, 15))).toBe(5)
  })
  it('is zero in the first year', () => {
    expect(ageAt(opens, Date.UTC(2023, 3, 2, 1))).toBe(0)
  })
  it('agrees with the opening moment that the birthday form works out', () => {
    const now = new Date('2026-12-23T12:00:00Z')
    expect(ageAt(birthdayOpenAt('2023-12-23', 18, now)!.toISOString(), now.getTime())).toBe(3)
    expect(ageAt(birthdayOpenAt('2023-12-25', 18, now)!.toISOString(), now.getTime())).toBe(2)
    expect(ageAt(birthdayOpenAt('2024-02-29', 18, now)!.toISOString(), now.getTime())).toBe(2)
  })
})

describe('birthday', () => {
  it('gives the day a child reaches an age', () => {
    expect(birthday(new Date(2041, 3, 2, 7).toISOString(), 4)).toEqual(new Date(2027, 3, 2, 7))
    // The same instant is still 29 February in UTC when it is morning in Sofia or Tokyo.
    expect(birthday(new Date(2044, 2, 1, 7).toISOString(), 5)).toEqual(new Date(2031, 2, 1, 7))
  })
})

describe('formatWait', () => {
  it('counts whole calendar days, whatever the time of day', () => {
    const evening = new Date(2026, 11, 23, 21, 40).getTime()
    expect(formatWait(new Date(2040, 11, 23, 7), evening)).toBe('14 years')
    expect(formatWait(new Date(2041, 3, 2, 7), evening)).toBe('14 years, 100 days')
    expect(formatWait(new Date(2027, 11, 24, 7), evening)).toBe('1 year, 1 day')
  })
  it('ticks in the last month', () => {
    const now = Date.UTC(2041, 3, 1, 7)
    expect(formatWait(new Date(now + 60_000), now)).toBe('00:01:00')
  })
})
