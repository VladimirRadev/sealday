import { describe, expect, it } from 'vitest'
import { birthdayOpenAt, formatCountdown, presetOpenAt } from './time'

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
  it('shows years and days for long locks', () => {
    expect(formatCountdown(365 * DAY * 3 + 14 * DAY + 5000)).toBe('3 years, 14 days')
    expect(formatCountdown(365 * DAY + 1000)).toBe('1 year, 0 days')
    expect(formatCountdown(40 * DAY)).toBe('40 days')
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
  it('opens on the morning of the birthday at that age', () => {
    expect(birthdayOpenAt('2023-04-02', 18, now)?.toISOString()).toBe('2041-04-02T07:00:00.000Z')
  })
  it('moves 29 February to 1 March in a common year', () => {
    expect(birthdayOpenAt('2024-02-29', 3, now)?.toISOString()).toBe('2027-03-01T07:00:00.000Z')
  })
  it('refuses an age already reached, a bad date or a silly age', () => {
    expect(birthdayOpenAt('2000-01-01', 18, now)).toBeNull()
    expect(birthdayOpenAt('not a date', 18, now)).toBeNull()
    expect(birthdayOpenAt('2023-04-02', 0, now)).toBeNull()
    expect(birthdayOpenAt('2023-04-02', 151, now)).toBeNull()
  })
})
