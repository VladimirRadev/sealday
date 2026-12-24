import { useEffect, useRef, useState } from 'react'
import { Hand, Pocket, Wave } from './Envelope'
import { peaksOf, recorderType, toHex } from './lib/audio'
import { backend, explain, PRACTICE, type Child } from './lib/backend'
import { leave } from './lib/leave'
import { QUESTIONS } from './lib/questions'
import { ageAt, formatDay, formatWait, inWords } from './lib/time'
import { Refusal } from './Refusal'

const MAX_SECONDS = 30
const MAX_BYTES = 600_000 // the database refuses a larger recording

type Draft = { words: string; sound?: { blob: Blob; peaks: number[]; seconds: number } }

/**
 * Five questions, one large button. The button is one element from the first question to the closed envelope,
 * so a parent with a child on the lap (or a keyboard) never has to look for the next one.
 * Without a `child` it is a practice run: the envelope is made when it closes, and opens one minute later.
 */
export function Birthday({ child, now }: { child?: Child; now: number }) {
  const [step, setStep] = useState(0)
  const [drafts, setDrafts] = useState<Draft[]>(() => QUESTIONS.map(() => ({ words: '' })))
  const [recorder, setRecorder] = useState<MediaRecorder | null>(null)
  const [levels, setLevels] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  const [prompting, setPrompting] = useState(false)
  const [typing, setTyping] = useState(false)
  const [problem, setProblem] = useState('')
  const [closed, setClosed] = useState<{ childId: string; opensAt: string } | null>(null)
  const [asked, setAsked] = useState(false)
  const stoppedAt = useRef(0)
  const gone = useRef(false)
  const request = useRef(0)
  const unusable = useRef('') // a format whose recorder delivered nothing here
  const firstTry = useRef(0)
  const mic = useRef<{ stream: MediaStream; context: AudioContext; analyser: AnalyserNode } | null>(null)

  const draft = drafts[step]
  const answered = (d: Draft) => !!d.sound || !!d.words.trim()
  const count = drafts.filter(answered).length
  const last = step === QUESTIONS.length - 1
  const age = child ? ageAt(child.opens_at, now) : null
  const change = (d: Partial<Draft>) => setDrafts((all) => all.map((x, i) => (i === step ? { ...x, ...d } : x)))

  useEffect(() => {
    leave.guarded = !closed && (count > 0 || !!recorder)
    const warn = (e: BeforeUnloadEvent) => { if (leave.guarded) e.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => { leave.guarded = false; window.removeEventListener('beforeunload', warn) }
  }, [closed, count, recorder])

  const letGoOfMic = () => {
    mic.current?.stream.getTracks().forEach((t) => t.stop())
    mic.current?.context.close()
    mic.current = null
  }
  useEffect(() => {
    gone.current = false
    return () => { gone.current = true; letGoOfMic() }
  }, [])

  const record = async () => {
    setProblem('')
    const type = typeof MediaRecorder === 'undefined' ? null : recorderType((t) => t !== unusable.current && MediaRecorder.isTypeSupported(t))
    if (!type || !navigator.mediaDevices) {
      setTyping(true)
      return setProblem('This browser cannot record sound. Write the answer down instead.')
    }
    const mine = ++request.current
    setBusy(true); setPrompting(true)
    try {
      if (!mic.current) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } })
        // The page was left, or the answer is being written, while the browser asked for the microphone.
        if (gone.current || mine !== request.current) return stream.getTracks().forEach((t) => t.stop())
        const context = new AudioContext()
        void context.resume() // Safari can start it suspended, and then every recording would look silent
        const analyser = context.createAnalyser()
        context.createMediaStreamSource(stream).connect(analyser)
        mic.current = { stream, context, analyser }
      }
      mic.current.stream.getTracks().forEach((t) => { t.enabled = true })
      const { stream, analyser } = mic.current
      const made = new MediaRecorder(stream, { mimeType: type.record, audioBitsPerSecond: 48_000 })
      const parts: Blob[] = []
      const heard: number[] = []
      const samples = new Float32Array(analyser.fftSize)
      const startedAt = Date.now()
      const timer = window.setInterval(() => {
        analyser.getFloatTimeDomainData(samples)
        heard.push(samples.reduce((max, s) => Math.max(max, Math.abs(s)), 0))
        setLevels([...heard])
        if (Date.now() - startedAt >= MAX_SECONDS * 1000 && made.state === 'recording') made.stop()
      }, 100)
      made.ondataavailable = (e) => { if (e.data.size) parts.push(e.data) }
      made.onstop = () => {
        clearInterval(timer)
        stream.getTracks().forEach((t) => { t.enabled = false })
        setRecorder(null)
        stoppedAt.current = Date.now()
        const seconds = (Date.now() - startedAt) / 1000
        const blob = new Blob(parts, { type: type.store })
        if (seconds >= 0.7 && !blob.size) {
          unusable.current = type.record
          return setProblem('The sound did not arrive. Press the button and record it again, or write the answer down.')
        }
        if (seconds < 0.7) return setProblem('That was too short to keep. Press the button, let the child speak, then press it again.')
        if (blob.size > MAX_BYTES) return setProblem('That recording is too large to keep. Record a shorter answer.')
        if (Math.max(...heard) < 0.01) setProblem('We heard almost nothing. Move closer to the microphone and record it again.')
        change({ sound: { blob, seconds, peaks: peaksOf(Float32Array.from(heard), Math.min(heard.length, 48)) } })
      }
      setLevels([])
      made.start()
      setRecorder(made)
    } catch (e) {
      if (mine !== request.current) return
      setTyping(true)
      const name = e instanceof DOMException ? e.name : ''
      setProblem(name === 'NotAllowedError'
        ? 'The browser did not let us use the microphone. Allow it in the settings next to the web address, then press the button again. Or write the answer down.'
        : name === 'NotFoundError' ? 'No microphone was found. Connect one and press the button again, or write the answer down.'
        : 'The microphone did not start. Close other programs that use it and press the button again, or write the answer down.')
    } finally {
      if (mine === request.current) { setBusy(false); setPrompting(false) }
    }
  }

  const close = async () => {
    setBusy(true); setProblem('')
    firstTry.current ||= now
    let made: string | null = null
    try {
      const answers = []
      for (const [i, d] of drafts.entries()) {
        if (!answered(d)) continue
        answers.push({
          question_no: i + 1, question: QUESTIONS[i], words: d.words.trim(),
          ...(d.sound && { audio: toHex(new Uint8Array(await d.sound.blob.arrayBuffer())), audio_type: d.sound.blob.type }),
        })
      }
      let target = child
      if (!target) {
        const opens_at = new Date(now + 60_000).toISOString()
        const { data, error } = await backend().from('children').insert({ name: PRACTICE, opens_at }).select().single()
        if (error) return setProblem(`${explain(error)} Your answers are still on this page.`)
        target = data
        made = data.id
      }
      const sealed = await backend().rpc('seal_envelope', { p_child_id: target.id, p_answers: answers })
      let done = !!sealed.data
      if (!done) { // the reply can get lost after the envelope was closed: look before saying that it failed
        const { data } = await backend().from('envelopes').select('age, sealed_at').eq('child_id', target.id)
        // An older envelope of this year was closed somewhere else, and these answers are not in it.
        done = !!data?.some((e) => e.age === (age ?? e.age) && new Date(e.sealed_at).getTime() > firstTry.current - 2000)
      }
      if (!done) {
        if (made) await backend().from('children').delete().eq('id', made)
        return setProblem(`${explain(sealed.error)} Your answers are still on this page.`)
      }
      letGoOfMic()
      setTimeout(() => setDrafts(QUESTIONS.map(() => ({ words: '' }))), 1500) // the page forgets them too, once the paper is inside
      setClosed({ childId: target.id, opensAt: target.opens_at })
    } finally { setBusy(false) }
  }

  const go = (to: number) => { setStep(to); setTyping(false); setProblem(''); setLevels([]) }
  const press = () => {
    if (busy) return // not `disabled`: that would take the keyboard focus away from the one button
    if (closed) return setAsked(true)
    if (recorder) return recorder.stop()
    if (!answered(draft)) return record()
    // The second tap of a double tap on Stop must not close the envelope, and neither may a tap that comes just after 30 seconds.
    if (last && Date.now() - stoppedAt.current < 1000) return
    return last ? close() : go(step + 1)
  }
  const label = closed ? 'Try to listen'
    : recorder ? 'Stop'
    : !answered(draft) ? 'Record the answer'
    : last ? (busy ? 'Closing…' : 'Close the envelope') : 'Next question'

  const left = closed ? new Date(closed.opensAt).getTime() - now : 0
  const who = child ? child.name : 'You'
  return (
    <section className="birthday">
      <p className="muted">{child ? `${child.name}, ${inWords(age!)} years old` : 'A practice envelope for yourself. It opens one minute after you close it.'}</p>
      <h1 aria-live="polite">{!closed ? QUESTIONS[step] : child ? 'Closed. Nobody can listen again, not even you.' : 'Closed. For one minute nobody can listen, not even you.'}</h1>
      {!closed && (
        <ol className="steps" aria-label={`Question ${step + 1} of ${QUESTIONS.length}`}>
          {QUESTIONS.map((q, i) => <li key={q} className={i === step ? 'now' : answered(drafts[i]) ? 'done' : ''} />)}
        </ol>
      )}
      <Pocket closed={!!closed} seal={age === null ? '✓' : String(age)} to={child ? `${child.name}, ${inWords(age!)} years old` : 'Me, today'}
        note={closed ? `Opens ${child ? formatDay(new Date(closed.opensAt)) : 'in one minute'}` : ''}>
        <Wave peaks={recorder ? levels.slice(-48).map((l) => Math.min(1, l * 3)) : draft.sound?.peaks ?? []} />
        <Hand age={age ?? 18}>{draft.words}</Hand>
      </Pocket>
      <div className="act">
        <button className={`btn btn-big ${recorder ? 'recording' : ''}`} onClick={press} aria-disabled={busy}>{label}</button>
        <p className="muted" role="status">
          {closed ? (left > 0 ? `It opens in ${formatWait(new Date(closed.opensAt), now)}.` : 'It is open now.')
            : recorder ? `Listening. ${Math.floor(levels.length / 10)} of ${MAX_SECONDS} seconds`
            : draft.sound ? `${Math.round(draft.sound.seconds)} seconds recorded.`
            : 'Up to 30 seconds.'}
        </p>
        {problem && <p className="error" role="alert">{problem}</p>}
        {closed ? (
          <>
            {asked && left > 0 && <Refusal childId={closed.childId} opensAt={closed.opensAt} />}
            <p><a href="#/">{left > 0 ? 'Go to the shelf' : 'Open it on the shelf'}</a></p>
          </>
        ) : prompting ? (
          <p className="others">
            <button className="link" onClick={() => { request.current++; setBusy(false); setPrompting(false); setTyping(true) }}>Write the answer down</button>
          </p>
        ) : !recorder && !busy && (
          <>
            {(typing || draft.sound || draft.words) && (
              <label className="words">
                {draft.sound ? 'The words beside it, if you like' : 'The answer, in their own words'}
                <textarea rows={2} maxLength={500} value={draft.words} onChange={(e) => change({ words: e.target.value })} />
              </label>
            )}
            <p className="others">
              {draft.sound && <button className="link" onClick={() => { change({ sound: undefined }); setLevels([]) }}>Record it again</button>}
              {!typing && !draft.sound && !draft.words && <button className="link" onClick={() => setTyping(true)}>Write the answer down</button>}
              {!answered(draft) && !last && <button className="link" onClick={() => go(step + 1)}>Skip this question</button>}
              {!answered(draft) && last && count > 0 && <button className="link" onClick={close}>Close it without this answer</button>}
              {step > 0 && <button className="link" onClick={() => go(step - 1)}>Back</button>}
            </p>
            <p className="muted small">There is no play button here, on purpose. {who === 'You' ? 'You hear it when the envelope opens.' : `The next person to hear this is ${who}, at eighteen.`}</p>
          </>
        )}
      </div>
    </section>
  )
}
