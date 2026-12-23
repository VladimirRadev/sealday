import { useCallback, useEffect, useState } from 'react'
import { Answers, type Voice } from './Answers'
import { Years } from './Envelope'
import { QuestionPicker } from './First'
import { fromHex, peaksOf } from './lib/audio'
import { backend, explain, PRACTICE, type Child, type SealedEnvelope } from './lib/backend'
import { ageAt, birthday, birthdayOpenAt, formatDay, formatWait, inWords } from './lib/time'
import { Refusal } from './Refusal'

/** The signed-in first page: a shelf for each child. */
export function Children({ now }: { now: number }) {
  const [children, setChildren] = useState<(Child & { envelopes: SealedEnvelope[] })[] | null>(null)
  const [error, setError] = useState('')
  const [adding, setAdding] = useState(false)
  const load = useCallback(() => {
    // parent_id is null only for the made-up example, which everybody may see.
    backend().from('children').select('*, envelopes(*)').not('parent_id', 'is', null).order('opens_at').then(({ data, error }) => {
      if (error) setError(explain(error)); else setChildren(data)
    })
  }, [])
  useEffect(load, [load])

  const deleteAll = async () => {
    if (!confirm('Delete every child, every envelope and every letter you wrote? Nobody can bring them back.')) return
    const a = await backend().from('children').delete().not('parent_id', 'is', null)
    const b = await backend().from('letters').delete().not('id', 'is', null)
    if (a.error || b.error) setError(explain(a.error ?? b.error))
    load()
  }

  if (error) return <p className="error center" role="alert">{error}</p>
  if (!children) return <p className="muted center">Fetching your envelopes…</p>
  return (
    <section>
      {children.map((c) => <Shelf key={c.id} child={c} envelopes={c.envelopes} now={now} onChange={load} />)}
      {children.length === 0 || adding
        ? <AddChild now={now} onAdded={() => { setAdding(false); load() }} />
        : <p className="center"><button className="link" onClick={() => setAdding(true)}>Add another child</button></p>}
      <p className="center">
        <a href="#/practice">Practise on yourself: that envelope opens after one minute</a>
      </p>
      {children.length > 0 && (
        <div className="center">
          <button className="link danger" onClick={deleteAll}>Delete everything</button>
          <p className="muted small">Every child, envelope, recording and letter. Your sign-in (name and email) stays.</p>
        </div>
      )}
    </section>
  )
}

function AddChild({ now, onAdded }: { now: number; onAdded: () => void }) {
  const [name, setName] = useState('')
  const [born, setBorn] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const opensAt = new Date(`${born}T00:00`).getTime() <= now ? birthdayOpenAt(born, 18, new Date(now)) : null

  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!opensAt) return
    setBusy(true); setError('')
    const { error } = await backend().from('children').insert({ name: name.trim(), opens_at: opensAt.toISOString() })
    setBusy(false)
    if (error) setError(explain(error)); else onAdded()
  }
  return (
    <form className="card add" onSubmit={add}>
      <h1>Whose voice is it?</h1>
      <div className="row">
        <label>First name or nickname <input required maxLength={40} pattern=".*\S.*" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" /></label>
        <label>Date of birth <input required type="date" value={born} onChange={(e) => setBorn(e.target.value)} /></label>
      </div>
      <p className="opens" aria-live="polite">
        {opensAt ? `All envelopes open on ${formatDay(opensAt)} at 07:00. Nobody can change that date later.`
          : born ? 'The envelopes are for a child who is not eighteen yet. Check the date of birth.' : ''}
      </p>
      <label className="tick"><input required type="checkbox" /> <span>I am a parent or guardian of this child, and I ask before I record.</span></label>
      <p className="muted small">We keep the name, the opening date and the answers. No surname, no picture, no place. You can delete everything at any time.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn btn-big" disabled={busy || !opensAt}>{busy ? 'One moment…' : 'Make the shelf'}</button>
    </form>
  )
}

function Shelf({ child, envelopes, now, onChange }: { child: Child; envelopes: SealedEnvelope[]; now: number; onChange: () => void }) {
  const [picked, setPicked] = useState<SealedEnvelope | null>(null)
  const [error, setError] = useState('')
  const practice = child.name === PRACTICE
  const left = new Date(child.opens_at).getTime() - now
  const open = left <= 0
  const age = ageAt(child.opens_at, now)
  const ages = envelopes.map((e) => e.age)
  const done = ages.includes(age)
  const remove = async (what: 'children' | 'envelopes', id: string, question: string) => {
    if (!confirm(question)) return
    const { error } = await backend().from(what).delete().eq('id', id)
    if (error) return setError(explain(error))
    setPicked(null)
    onChange()
  }

  return (
    <article className="shelf">
      <h1>{practice ? 'Your practice envelope' : open ? `${child.name} is eighteen` : `${child.name}, ${inWords(age)} years old`}</h1>
      {!open && !practice && (
        <div className="act">
          {done ? (
            <p>
              The envelope of this year is closed. {age < 17
                ? `The next one waits for ${formatDay(birthday(child.opens_at, age + 1))}, when ${child.name} turns ${inWords(age + 1)}.`
                : 'It was the last one. The next birthday opens them all.'}
            </p>
          ) : <a className="btn btn-big" href={`#/ask/${child.id}`}>Ask {child.name} the five questions</a>}
        </div>
      )}
      {!open && envelopes.length > 0 && <p className="muted">{practice ? 'It opens' : 'All of them open'} in {formatWait(new Date(child.opens_at), now)}.</p>}
      {!practice && (
        <Years from={Math.min(age, 17, ...ages)} sealed={ages} open={open} opensAt={child.opens_at}
          picked={picked?.age} onPick={open ? undefined : (a) => setPicked(envelopes.find((e) => e.age === a) ?? null)} />
      )}
      {!open && !practice && envelopes.length > 0 && !picked && <p className="muted small">Press an envelope to try to listen.</p>}
      {picked && !open && (
        <div className="act">
          <Refusal key={picked.id} envelopeId={picked.id} opensAt={child.opens_at} />
          <button className="link" onClick={() => remove('envelopes', picked.id, `Burn the envelope of age ${picked.age}? The recording is deleted for good.`)}>Burn this envelope</button>
        </div>
      )}
      {open && <Opened child={child} envelopes={envelopes} />}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="link danger" onClick={() => remove('children', child.id, `Delete ${practice ? 'this practice envelope' : `${child.name} and all envelopes`}? Nobody can bring them back.`)}>
        {practice ? 'Delete the practice envelope' : `Delete ${child.name} and all envelopes`}
      </button>
    </article>
  )
}

/** After the date: one question through all the years, or all five questions when there is a single envelope. */
function Opened({ child, envelopes }: { child: Child; envelopes: SealedEnvelope[] }) {
  const [question, setQuestion] = useState(0)
  const [voices, setVoices] = useState<Voice[] | null>(null)
  const [error, setError] = useState('')
  const single = envelopes.length === 1

  useEffect(() => {
    let stop = false
    const urls: string[] = []
    // The clock on the screen can be a moment ahead of the database: ask again until it agrees.
    const load = async (tries: number) => {
      const ask = backend().from('answers').select('*, envelopes!inner(age, child_id)').eq('envelopes.child_id', child.id)
      const { data, error } = await (single ? ask : ask.eq('question_no', question + 1)).order('question_no')
      if (stop) return
      if (error) return setError(explain(error))
      if (!data.length && tries < 5) { setTimeout(() => load(tries + 1), 1500); return }
      const rows = data.toSorted((a, b) => a.envelopes.age - b.envelopes.age)
      const next = await Promise.all(rows.map(async (r): Promise<Voice> => {
        const voice = { label: single ? r.question : String(r.envelopes.age), age: r.envelopes.age, words: r.words }
        if (!r.audio) return { ...voice, peaks: [] }
        const bytes = fromHex(r.audio)
        const url = URL.createObjectURL(new Blob([bytes], { type: r.audio_type ?? '' }))
        urls.push(url)
        const sound = await new OfflineAudioContext(1, 1, 16_000).decodeAudioData(bytes.buffer).catch(() => null)
        return { ...voice, url, seconds: sound?.duration, peaks: sound ? peaksOf(sound.getChannelData(0), 48) : [] }
      }))
      if (!stop) setVoices(next)
    }
    load(0)
    return () => { stop = true; urls.forEach((u) => URL.revokeObjectURL(u)) }
  }, [child.id, question, single])

  if (error) return <p className="error" role="alert">{error}</p>
  return (
    <div className="opened">
      {!single && <QuestionPicker value={question} onChange={(q) => { setVoices(null); setQuestion(q) }} />}
      {!voices ? <p className="muted">Opening…</p>
        : voices.length ? <Answers key={question} voices={voices} /> : <p className="muted">Nobody answered this question.</p>}
    </div>
  )
}
