import { useCallback, useEffect, useState } from 'react'
import { backend, explain, SEAL_COLORS, type Child, type Letter, type SealColor } from './lib/backend'
import { Birthday } from './Birthday'
import { Children } from './Children'
import { Example, First } from './First'
import { mayLeave } from './lib/leave'
import { ageAt, birthdayOpenAt, formatCountdown, PRESETS, presetOpenAt, type Preset } from './lib/time'

type User = { id: string; name?: string | null; email?: string | null }
type Route = { page: 'home' | 'example' | 'start' | 'practice' | 'letters' | 'write' }
  | { page: 'ask' | 'letter'; id: string } | { page: 'claim'; token: string }

function parseRoute(hash: string): Route {
  const [, page, arg] = hash.replace(/^#/, '').split('/')
  if (page === 'example' || page === 'start' || page === 'practice' || page === 'letters' || page === 'write') return { page }
  if ((page === 'ask' || page === 'letter') && arg) return { page, id: arg }
  if (page === 'claim' && arg) return { page: 'claim', token: arg }
  return { page: 'home' }
}
const go = (path: string) => { window.location.hash = path }

/** Offset between this device and the database's clock; every countdown follows the database. */
function useServerClock() {
  const [offset, setOffset] = useState(0)
  const [tick, setTick] = useState(() => Date.now())
  useEffect(() => {
    const sync = async () => {
      const sent = Date.now()
      const { data } = await backend().rpc('server_now')
      if (data) setOffset(new Date(data).getTime() - (sent + Date.now()) / 2)
    }
    sync() // once: asking again on a timer would keep a sleeping free backend awake for every forgotten tab
    const t = setInterval(() => setTick(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  return { now: tick + offset, offset }
}

function wasSignedIn() {
  try { return !!localStorage.getItem('sealday-signed-in') } catch { return false }
}

export default function App() {
  // A first-time visitor sees the first screen at once, also while a sleeping backend wakes up.
  const [user, setUser] = useState<User | null | undefined>(() => (wasSignedIn() ? undefined : null))
  const [route, setRoute] = useState(() => parseRoute(window.location.hash))
  const clock = useServerClock()

  useEffect(() => {
    let here = window.location.hash
    const onHash = () => {
      if (!mayLeave()) return history.pushState(null, '', here || '#/')
      here = window.location.hash
      setRoute(parseRoute(here))
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onHash)
    backend().auth.getSession().then(({ data }) => setUser((u) => u ?? data?.session?.user ?? null))
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    try {
      if (user) localStorage.setItem('sealday-signed-in', '1')
      else if (user === null) localStorage.removeItem('sealday-signed-in')
    } catch { /* storage is blocked: then the first screen shows for a moment before the shelf */ }
  }, [user])

  const signOut = async () => { if (!mayLeave()) return; await backend().auth.signOut(); setUser(null); go('/') }

  return (
    <div className="app">
      <header className="topbar">
        <a className="brand" href="#/"><span className="brand-seal" aria-hidden>S</span> Sealday</a>
        <nav>
          <a href="#/letters">Letters</a>
          {user ? <button className="link" onClick={signOut}>Sign out</button> : <a href="#/start">Sign in</a>}
        </nav>
      </header>
      <main>
        {route.page === 'example' ? <Example />
          : user === undefined ? <p className="muted center">Checking sign-in…</p>
          : route.page === 'claim' ? <Claim token={route.token} user={user} onSignedIn={setUser} now={clock.now} />
          : !user ? (route.page === 'home' ? <First now={clock.now} />
            : route.page === 'letters' || route.page === 'write' || route.page === 'letter' ? <LettersIntro onSignedIn={setUser} now={clock.now} />
            : <section className="start"><AuthForm onSignedIn={setUser} title="Make a shelf for your child" /></section>)
          : route.page === 'practice' ? <Birthday key="practice" now={clock.now} />
          : route.page === 'ask' ? <Ask key={route.id} id={route.id} now={clock.now} />
          : route.page === 'letters' ? <Shelf user={user} now={clock.now} />
          : route.page === 'write' ? <Write now={clock.now} />
          : route.page === 'letter' ? <LetterPage key={route.id} id={route.id} user={user} now={clock.now} offset={clock.offset} />
          : <Children now={clock.now} />}
      </main>
      <footer className="footer">
        The lock lives in the database on AWS Amplify Gen 3: its own clock keeps every envelope closed until the day.
      </footer>
      {/* The uneven edge of a crayon, for the handwriting and the sound waves. */}
      <svg width="0" height="0" aria-hidden><filter id="crayon"><feTurbulence type="fractalNoise" baseFrequency="0.09" numOctaves="2" /><feDisplacementMap in="SourceGraphic" scale="3.5" /></filter></svg>
    </div>
  )
}

/** Finds the child of a birthday page. */
function Ask({ id, now }: { id: string; now: number }) {
  const [child, setChild] = useState<(Child & { envelopes: { age: number }[] }) | null | undefined>(undefined)
  const [error, setError] = useState('')
  useEffect(() => {
    backend().from('children').select('*, envelopes(age)').eq('id', id).maybeSingle().then(({ data, error }) => {
      if (error) setError(explain(error)); else setChild(data)
    })
  }, [id])
  if (error) return <p className="error center" role="alert">{error}</p>
  if (child === undefined) return <p className="muted center">One moment…</p>
  if (child === null) return <div className="card empty"><p>This shelf does not exist or is not yours to see.</p><a href="#/">Back to your shelf</a></div>
  // `child` was read when the page opened, so the envelope that this page closes itself is not in it.
  if (child.envelopes.some((e) => e.age === ageAt(child.opens_at, now))) {
    return <div className="card empty"><p>The envelope of this year is closed already. The next one waits for the next birthday.</p><a href="#/">Back to your shelf</a></div>
  }
  return <Birthday child={child} now={now} />
}

/** The letters that Sealday began with: what they are, and the way in. */
function LettersIntro({ onSignedIn, now }: { onSignedIn: (u: User) => void; now: number }) {
  return (
    <section className="landing">
      <div className="hero">
        <h1>Write it now.<br />Open it when it matters.</h1>
        <p className="lead">
          Sealday keeps a letter sealed until the day you choose: your daughter's 18th birthday, a year from today,
          the morning after the exam. Not even you can read it early. The database refuses, not the app.
        </p>
        <Envelope from="Mum" to="Mila, at 18" color="crimson" caption={formatCountdown(Date.UTC(2041, 3, 2, 7) - now, now)} />
      </div>
      <AuthForm onSignedIn={onSignedIn} />
    </section>
  )
}

function AuthForm({ onSignedIn, title = 'Start your first letter' }: { onSignedIn: (u: User) => void; title?: string }) {
  const [mode, setMode] = useState<'up' | 'in'>('up')
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value })

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setError('')
    const auth = backend().auth
    if (mode === 'up') {
      const up = await auth.signUp.email({ email: form.email, password: form.password, name: form.name })
      if (up.error) { setBusy(false); return setError(explain(up.error)) }
    }
    const signIn = await auth.signIn.email({ email: form.email, password: form.password })
    if (signIn.error) { setBusy(false); return setError(explain(signIn.error)) }
    if (mode === 'up') await sealWelcomeLetter(form.name)
    const { data } = await auth.getSession()
    setBusy(false)
    if (data?.session?.user) onSignedIn(data.session.user)
  }

  return (
    <form className="card auth" onSubmit={submit}>
      <h2>{mode === 'up' ? title : 'Welcome back'}</h2>
      {mode === 'up' && (
        <label>Your name <input required maxLength={60} value={form.name} onChange={set('name')} autoComplete="name" /></label>
      )}
      <label>Email <input required type="email" value={form.email} onChange={set('email')} autoComplete="email" /></label>
      <label>Password
        <input required type="password" minLength={8} value={form.password} onChange={set('password')}
          autoComplete={mode === 'up' ? 'new-password' : 'current-password'} />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn" disabled={busy}>{busy ? 'One moment…' : mode === 'up' ? 'Create account' : 'Sign in'}</button>
      <button type="button" className="link" onClick={() => { setMode(mode === 'up' ? 'in' : 'up'); setError('') }}>
        {mode === 'up' ? 'I already have an account' : 'Create a new account'}
      </button>
    </form>
  )
}

/** Every new account gets one letter that opens a minute later, so the first visit shows the whole idea. */
async function sealWelcomeLetter(name: string) {
  const { data: now } = await backend().rpc('server_now')
  if (!now) return
  await backend().rpc('seal_letter', {
    p_title: 'Open me in a minute',
    p_body: `Hello ${name || 'there'},\n\nThis letter was sealed the moment you created your account. For one minute it sat in the database, and nobody could read it through Sealday: not you, not anyone you shared it with, not someone who set their computer's clock forward. The database only lets the words out once its own clock reaches the opening time.\n\nNow write the one that matters. Pick a day years away and say the thing you want them to hear then.\n\nSealday`,
    p_open_at: presetOpenAt('minute', new Date(now)).toISOString(),
    p_recipient_label: 'Future me',
    p_seal_color: 'gold',
  })
}

function Envelope({ from, to, color, caption, open = false, initial = from }: { from: string; to: string; color: string; caption?: string; open?: boolean; initial?: string }) {
  return (
    <div className={`envelope ${open ? 'is-open' : ''}`}>
      <div className="flap" />
      <div className={`seal seal-${color}`} aria-hidden>{(initial.trim()[0] ?? 'S').toUpperCase()}</div>
      <div className="address">
        <span className="small">From {from || 'someone'}</span>
        <strong>To {to}</strong>
        {caption && <span className="countdown">{caption}</span>}
      </div>
    </div>
  )
}

function Shelf({ user, now }: { user: User; now: number }) {
  const [letters, setLetters] = useState<Letter[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    backend().from('letters').select('*').order('open_at').then(({ data, error }) => {
      if (error) setError(explain(error)); else setLetters(data)
    })
  }, [])
  if (error) return <p className="error center">{error}</p>
  if (!letters) return <p className="muted center">Fetching your letters…</p>

  const sealed = letters.filter((l) => new Date(l.open_at).getTime() > now)
  const opened = letters.filter((l) => new Date(l.open_at).getTime() <= now).reverse()
  return (
    <section>
      <h1>Your letters</h1>
      <p>A letter in your own words, with a date of its own. <a className="btn btn-small" href="#/write">Write a letter</a></p>
      {letters.length === 0 && <p className="muted">No letters yet.</p>}
      <LetterGrid title={`Sealed (${sealed.length})`} letters={sealed} user={user} now={now} />
      <LetterGrid title={`Opened (${opened.length})`} letters={opened} user={user} now={now} />
    </section>
  )
}

function LetterGrid({ title, letters, user, now }: { title: string; letters: Letter[]; user: User; now: number }) {
  if (!letters.length) return null
  return (
    <>
      <h2 className="section">{title}</h2>
      <ul className="grid">
        {letters.map((l) => {
          const left = new Date(l.open_at).getTime() - now
          return (
            <li key={l.id}>
              <a href={`#/letter/${l.id}`} className="tile" aria-label={`${l.title}, ${left > 0 ? `opens in ${formatCountdown(left, now)}` : 'open'}`}>
                <Envelope from={l.author_id === user.id ? 'you' : l.author_name} initial={l.author_name} to={l.recipient_label} color={l.seal_color}
                  caption={left > 0 ? formatCountdown(left, now) : 'Open'} open={left <= 0} />
                <span className="tile-title">{l.title}</span>
              </a>
            </li>
          )
        })}
      </ul>
    </>
  )
}

function Write({ now }: { now: number }) {
  const [title, setTitle] = useState('')
  const [to, setTo] = useState('Future me')
  const [body, setBody] = useState('')
  const [color, setColor] = useState<SealColor>('crimson')
  const [when, setWhen] = useState<Preset | 'birthday' | 'date'>('year')
  const [birthdate, setBirthdate] = useState('')
  const [age, setAge] = useState(18)
  const [date, setDate] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const serverNow = new Date(now)
  const openAt = when === 'birthday' ? birthdayOpenAt(birthdate, age, serverNow)
    : when === 'date' ? (date && new Date(date) > serverNow ? new Date(date) : null)
    : presetOpenAt(when, serverNow)

  const seal = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!openAt) return setError('Pick an opening time in the future.')
    setBusy(true); setError('')
    const { data, error } = await backend().rpc('seal_letter', {
      p_title: title.trim(), p_body: body, p_open_at: openAt.toISOString(), p_recipient_label: to.trim() || 'Future me', p_seal_color: color,
    })
    setBusy(false)
    if (error || !data) return setError(explain(error))
    go(`/letter/${data}`)
  }

  return (
    <form className="card write" onSubmit={seal}>
      <h1>Write a letter</h1>
      <p className="muted">Once you press Seal, the letter cannot be read, edited or re-dated by anyone until it opens. You can only burn it.</p>
      <div className="row">
        <label>To <input required maxLength={80} value={to} onChange={(e) => setTo(e.target.value)} placeholder="Future me, Mila at 18…" /></label>
        <label>Title on the envelope <input required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="For your 18th birthday" /></label>
      </div>
      <label>Letter
        <textarea required maxLength={20000} rows={10} value={body} onChange={(e) => setBody(e.target.value)}
          placeholder="Write what you want them to read on that day." />
      </label>
      <span className="muted small">{body.length.toLocaleString()} / 20,000 characters</span>

      <fieldset>
        <legend>Opens</legend>
        <div className="chips">
          {PRESETS.map((p) => (
            <label key={p.id} className={`chip ${when === p.id ? 'on' : ''}`}>
              <input type="radio" name="when" checked={when === p.id} onChange={() => setWhen(p.id)} />{p.label}
            </label>
          ))}
          <label className={`chip ${when === 'birthday' ? 'on' : ''}`}><input type="radio" name="when" checked={when === 'birthday'} onChange={() => setWhen('birthday')} />On a birthday</label>
          <label className={`chip ${when === 'date' ? 'on' : ''}`}><input type="radio" name="when" checked={when === 'date'} onChange={() => setWhen('date')} />On a date</label>
        </div>
        {when === 'birthday' && (
          <div className="row">
            <label>Their date of birth <input type="date" required value={birthdate} onChange={(e) => setBirthdate(e.target.value)} /></label>
            <label>Open when they turn <input type="number" min={1} max={150} required value={age} onChange={(e) => setAge(Number(e.target.value))} /></label>
          </div>
        )}
        {when === 'date' && (
          <label>Date and time <input type="datetime-local" required value={date} onChange={(e) => setDate(e.target.value)} /></label>
        )}
        <p className="opens" aria-live="polite">
          {openAt ? <>Opens {openAt.toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' })} · in {formatCountdown(openAt.getTime() - now, now)}</> : 'Pick an opening time in the future.'}
        </p>
      </fieldset>

      <fieldset>
        <legend>Wax seal</legend>
        <div className="chips">
          {SEAL_COLORS.map((c) => (
            <label key={c} className={`swatch seal-${c} ${color === c ? 'on' : ''}`} title={c}>
              <input type="radio" name="color" checked={color === c} onChange={() => setColor(c)} aria-label={c} />
            </label>
          ))}
        </div>
      </fieldset>

      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn btn-seal" disabled={busy || !openAt}>{busy ? 'Sealing…' : 'Seal it'}</button>
    </form>
  )
}

function LetterPage({ id, user, now, offset }: { id: string; user: User; now: number; offset: number }) {
  const [letter, setLetter] = useState<Letter | null | undefined>(undefined)
  const [body, setBody] = useState<string | null>(null)
  const [peek, setPeek] = useState<string>('')
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    backend().from('letters').select('*').eq('id', id).maybeSingle().then(({ data, error }) => {
      if (error) setError(explain(error)); else setLetter(data)
    })
  }, [id])

  const fetchBody = useCallback(async () => {
    const { data, error } = await backend().rpc('open_letter', { p_letter_id: id })
    if (error) { setError(explain(error)); return null }
    return data
  }, [id])

  const left = letter ? new Date(letter.open_at).getTime() - now : 1
  const isOpenTime = left <= 0
  useEffect(() => {
    if (!isOpenTime || body !== null) return
    // The screen's countdown can reach zero a moment before the database agrees: ask again until it does.
    let stop = false
    let tries = 0
    const poll = async () => {
      const rows = await fetchBody()
      if (stop || !rows) return
      if (rows[0]) setBody(rows[0].body)
      else if (++tries < 20) setTimeout(poll, 1500)
      // Still nothing after 30 s: the letter may have been burned, so ask for the envelope again.
      else backend().from('letters').select('*').eq('id', id).maybeSingle().then(({ data }) => { if (!stop) setLetter(data) })
    }
    poll()
    return () => { stop = true }
  }, [isOpenTime, body, fetchBody, id])

  if (error) return <p className="error center">{error}</p>
  if (letter === undefined) return <p className="muted center">Fetching the letter…</p>
  if (letter === null) return <div className="card empty"><p>This letter does not exist or is not yours to see.</p><a href="#/letters">Back to your letters</a></div>

  const mine = letter.author_id === user.id
  const claimUrl = `${window.location.origin}${window.location.pathname}#/claim/${letter.claim_token}`
  const tryPeek = async () => {
    const rows = await fetchBody()
    setPeek(rows ? `POST /rest/rpc/open_letter (letter ${letter.id.slice(0, 8)}…)  →  ${JSON.stringify(rows)}` : '')
  }
  const burn = async () => {
    if (!confirm('Burn this letter? It is deleted for good, for you and the recipient.')) return
    const { error } = await backend().from('letters').delete().eq('id', letter.id)
    if (error) setError(explain(error)); else go('/letters')
  }

  return (
    <section className="letter-page">
      <a href="#/letters" className="link">← Your letters</a>
      <Envelope from={mine ? 'you' : letter.author_name} initial={letter.author_name} to={letter.recipient_label} color={letter.seal_color} open={body !== null} />
      <h1 className="center">{letter.title}</h1>
      {body !== null ? (
        <article className="paper">
          <p className="small muted">Sealed {new Date(letter.sealed_at).toLocaleString()} · opened {new Date(letter.open_at).toLocaleString()}</p>
          {body.split('\n').map((line, i) => <p key={i}>{line || '\u00a0'}</p>)}
          <p className="signature">— {letter.author_name || 'you'}</p>
        </article>
      ) : (
        <div className="card center">
          <p className="big-countdown" aria-live="off">{isOpenTime ? 'Opening…' : formatCountdown(left, now)}</p>
          <p className="muted">Opens {new Date(letter.open_at).toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' })}</p>
          <p className="small muted">Countdown follows the database's clock{Math.abs(offset) > 2000 ? ` (your device is ${Math.round(offset / 1000)} s off)` : ''}.</p>
          {!isOpenTime && (
            <>
              <button className="btn btn-ghost" onClick={tryPeek}>Try to read it now</button>
              {peek && (
                <div className="peek" role="status">
                  <code>{peek}</code>
                  <p className="small">The database answered with an empty list. It looks at its own clock first; there was nothing for the app to unlock.</p>
                </div>
              )}
            </>
          )}
        </div>
      )}
      {mine && letter.recipient_label !== 'Future me' && (
        <div className="card share">
          <h2>{letter.recipient_id ? 'Delivered' : 'Give this letter to ' + letter.recipient_label}</h2>
          {letter.recipient_id ? <p className="muted">{letter.recipient_label} has kept this letter on their shelf. It opens for both of you at the same moment.</p> : (
            <>
              <p className="muted">Send this link. They sign in once to keep the letter; they still cannot read it before it opens.</p>
              <div className="copy">
                <input readOnly value={claimUrl} onFocus={(e) => e.target.select()} aria-label="Link for the recipient" />
                <button className="btn btn-small" onClick={async () => { await navigator.clipboard.writeText(claimUrl); setCopied(true) }}>{copied ? 'Copied' : 'Copy'}</button>
              </div>
            </>
          )}
        </div>
      )}
      {mine && <button className="link danger" onClick={burn}>Burn this letter</button>}
    </section>
  )
}

function Claim({ token, user, onSignedIn, now }: { token: string; user: User | null; onSignedIn: (u: User) => void; now: number }) {
  type Peek = { author_name: string; recipient_label: string; seal_color: string; open_at: string; claimed: boolean }
  const [info, setInfo] = useState<Peek | null | undefined>(undefined)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    backend().rpc('peek_letter', { p_token: token }).then(({ data, error }) => {
      if (error) setError(explain(error)); else setInfo(data?.[0] ?? null)
    })
  }, [token])

  const keep = async () => {
    setBusy(true)
    const { data, error } = await backend().rpc('claim_letter', { p_token: token })
    setBusy(false)
    if (error) return setError(explain(error))
    if (!data) return setError('This letter is yours already, or someone else has kept it.')
    go(`/letter/${data}`)
  }

  if (error) return <p className="error center">{error}</p>
  if (info === undefined) return <p className="muted center">Looking for the letter…</p>
  if (info === null) return <div className="card empty"><p>This link does not match any letter.</p></div>
  return (
    <section className="claim">
      <h1 className="center">{info.author_name || 'Someone'} sealed a letter for you</h1>
      <Envelope from={info.author_name} to={info.recipient_label} color={info.seal_color}
        caption={formatCountdown(new Date(info.open_at).getTime() - now, now)} />
      <p className="center muted">It opens {new Date(info.open_at).toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' })}. Until then nobody can read it, {info.author_name || 'its author'} included.</p>
      {user ? (
        <div className="center"><button className="btn" onClick={keep} disabled={busy}>{busy ? 'Keeping…' : info.claimed ? 'Open it on my shelf' : 'Keep it on my shelf'}</button></div>
      ) : (
        <AuthForm onSignedIn={onSignedIn} title={info.claimed ? 'Someone already kept this letter. If it was you, sign in' : 'Create an account to keep it'} />
      )}
    </section>
  )
}
