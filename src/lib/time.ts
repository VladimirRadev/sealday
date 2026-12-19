const SECOND = 1000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const YEAR = 365 * DAY

const pad = (n: number) => String(n).padStart(2, '0')
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** Time left until a letter opens, in the shape a person reads at a glance. */
export function formatCountdown(ms: number): string {
  if (ms <= 0) return 'Open now'
  const total = Math.ceil(ms / SECOND) * SECOND
  if (total >= YEAR) {
    const years = Math.floor(total / YEAR)
    return `${plural(years, 'year')}, ${plural(Math.floor((total % YEAR) / DAY), 'day')}`
  }
  if (total >= 30 * DAY) return plural(Math.floor(total / DAY), 'day')
  const clock = `${pad(Math.floor((total % DAY) / HOUR))}:${pad(Math.floor((total % HOUR) / MINUTE))}:${pad(Math.floor((total % MINUTE) / SECOND))}`
  return total >= DAY ? `${plural(Math.floor(total / DAY), 'day')} ${clock}` : clock
}

export type Preset = 'minute' | 'week' | 'year' | 'fiveYears'

export const PRESETS: { id: Preset; label: string }[] = [
  { id: 'minute', label: 'In 1 minute (try it)' },
  { id: 'week', label: 'In a week' },
  { id: 'year', label: 'In a year' },
  { id: 'fiveYears', label: 'In 5 years' },
]

/** Open time for a preset, counted from the database's clock, not the device's. */
export function presetOpenAt(preset: Preset, serverNow: Date): Date {
  const d = new Date(serverNow)
  if (preset === 'minute') return new Date(d.getTime() + MINUTE)
  if (preset === 'week') return new Date(d.getTime() + 7 * DAY)
  d.setUTCFullYear(d.getUTCFullYear() + (preset === 'year' ? 1 : 5))
  return d
}

/**
 * A morning hour (07:00 UTC) on the day someone born on `birthdate`
 * (YYYY-MM-DD) turns `age`. 29 February falls on 1 March in common years.
 * Null when the date is invalid, the age is out of range, or that birthday has passed.
 */
export function birthdayOpenAt(birthdate: string, age: number, serverNow: Date): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthdate)
  if (!m || !Number.isInteger(age) || age < 1 || age > 150) return null
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const born = new Date(Date.UTC(y, mo - 1, d))
  if (born.getUTCMonth() !== mo - 1 || born.getUTCDate() !== d) return null
  const open = new Date(Date.UTC(y + age, mo - 1, d, 7))
  return open > serverNow ? open : null
}
