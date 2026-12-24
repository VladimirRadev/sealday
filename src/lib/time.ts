const SECOND = 1000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

const pad = (n: number) => String(n).padStart(2, '0')
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** `from` moved forward by whole calendar years (29 February rolls to 1 March, like presetOpenAt). */
const addYears = (from: number, years: number) => {
  const d = new Date(from)
  d.setUTCFullYear(d.getUTCFullYear() + years)
  return d.getTime()
}

/**
 * Time left until a letter opens, in the shape a person reads at a glance.
 * `from` is the current time: years are counted on the calendar, so leap days do not show up as an extra day.
 */
export function formatCountdown(ms: number, from: number = Date.now()): string {
  if (ms <= 0) return 'Open now'
  const total = Math.ceil(ms / SECOND) * SECOND
  const end = from + total
  let years = 0
  while (addYears(from, years + 1) <= end) years++
  if (years > 0) return `${plural(years, 'year')}, ${plural(Math.floor((end - addYears(from, years)) / DAY), 'day')}`
  if (total >= 30 * DAY) return plural(Math.floor(total / DAY), 'day')
  const clock = `${pad(Math.floor((total % DAY) / HOUR))}:${pad(Math.floor((total % HOUR) / MINUTE))}:${pad(Math.floor((total % MINUTE) / SECOND))}`
  return total >= DAY ? `${plural(Math.floor(total / DAY), 'day')} ${clock}` : clock
}

/**
 * The wait until a birthday, in calendar days, so that an envelope closed on the fourth birthday opens "in 14 years"
 * and not "in 13 years, 365 days". Under a month it is the ticking clock.
 */
export function formatWait(opensAt: Date, now: number): string {
  const left = opensAt.getTime() - now
  if (left < 30 * DAY) return formatCountdown(left, now)
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
  const from = day(new Date(now))
  return formatCountdown(day(opensAt) - from, from).replace(/, 0 days$/, '')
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
 * 07:00 in the writer's own time zone on the day someone born on `birthdate`
 * (YYYY-MM-DD) turns `age`. 29 February falls on 1 March in common years.
 * Null when the date is invalid, the age is out of range, or that birthday has passed.
 */
export function birthdayOpenAt(birthdate: string, age: number, serverNow: Date): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthdate)
  if (!m || !Number.isInteger(age) || age < 1 || age > 150) return null
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const born = new Date(y, mo - 1, d)
  if (born.getMonth() !== mo - 1 || born.getDate() !== d) return null
  const open = new Date(y + age, mo - 1, d, 7)
  return open > serverNow ? open : null
}

/** The day a child turns `age`, from the opening moment on the 18th birthday. */
export function birthday(opensAt: string, age: number): Date {
  const d = new Date(opensAt)
  return new Date(d.getFullYear() + age - 18, d.getMonth(), d.getDate(), 7)
}

/** Age in full years at `now`, counted like age_at() in the database: from midnight, 7 hours before the opening. */
export function ageAt(opensAt: string, now: number): number {
  const birth = new Date(new Date(opensAt).getTime() - 7 * HOUR)
  const day = birth.getUTCDate()
  birth.setUTCFullYear(birth.getUTCFullYear() - 18)
  if (birth.getUTCDate() !== day) birth.setUTCDate(0) // 29 February goes back to the 28th, as in Postgres
  const born = birth.getTime()
  let age = 0
  while (addYears(born, age + 1) <= now) age++
  return age
}

/** "2 April 2041", in the reader's own time zone. */
export const formatDay = (d: Date) => `${d.getDate()} ${d.toLocaleString('en', { month: 'long' })} ${d.getFullYear()}`

const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen']
/** "three", as it is said out loud. */
export const inWords = (age: number) => NUMBERS[age] ?? String(age)
