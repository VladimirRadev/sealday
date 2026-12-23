import { useState } from 'react'
import { Answers } from './Answers'
import { Hand, Pocket, Wave, Years } from './Envelope'
import { drawnPeaks } from './lib/audio'
import { EXAMPLE, EXAMPLE_ANSWERS, EXAMPLE_FIRST_AGE } from './lib/example'
import { QUESTIONS } from './lib/questions'
import { formatCountdown, formatDay } from './lib/time'
import { Refusal } from './Refusal'

const FIRST_ANSWER = EXAMPLE_ANSWERS[0][0]

/** The first screen: one button closes the envelope, tries to listen, and then goes to the eighteenth birthday. */
export function First({ now }: { now: number }) {
  const [step, setStep] = useState<'said' | 'closed' | 'refused'>('said')
  const opens = new Date(EXAMPLE.opensAt)
  const press = () => {
    if (step === 'said') setStep('closed')
    else if (step === 'closed') setStep('refused')
    else window.location.hash = '/example'
  }
  return (
    <section className="first">
      <h1>She is three. She has something to tell herself at eighteen.</h1>
      <p className="lead">
        Once a year, on the birthday, you ask five questions and your child answers out loud. Then the envelope closes.
        Nobody can listen again, not even you, until the morning of the eighteenth birthday.
      </p>
      <Pocket closed={step !== 'said'} seal="3" to="Mila, three years old" note={`Opens ${formatDay(opens)}`}>
        <small>{QUESTIONS[0]}</small>
        <Wave peaks={drawnPeaks(FIRST_ANSWER)} />
        <Hand age={3}>{FIRST_ANSWER}</Hand>
      </Pocket>
      <div className="act">
        <button className="btn btn-big" onClick={press}>
          {step === 'said' ? 'Close the envelope' : step === 'closed' ? 'Try to listen' : `Go to the morning of ${formatDay(opens)}`}
        </button>
        {step === 'closed' && <p className="muted" role="status">Closed. It opens in {formatCountdown(opens.getTime() - now, now)}.</p>}
        {step === 'refused' && <Refusal envelopeId={EXAMPLE.envelopeId} opensAt={EXAMPLE.opensAt} />}
        <p className="muted small">Mila is a made-up example. <a href="#/start">Start with your own child</a></p>
      </div>
      <div className="row-of-years">
        <h2>One envelope a year. All of them open on one morning.</h2>
        <Years from={EXAMPLE_FIRST_AGE} sealed={[3]} opensAt={EXAMPLE.opensAt} />
      </div>
    </section>
  )
}

/** The made-up child on the day all envelopes open. Nothing here comes from the database, and the page says so. */
export function Example() {
  const [question, setQuestion] = useState(0)
  const voices = EXAMPLE_ANSWERS[question].map((words, i) => {
    const age = EXAMPLE_FIRST_AGE + i
    return { label: String(age), age, words, peaks: drawnPeaks(words) }
  })
  return (
    <section className="opened">
      <p className="made-up">
        This page is acted out. Mila is a made-up example and the year is not 2041 yet, so the waves are drawn and there is
        no sound. We did not want to borrow a real child's voice. With your own envelopes you hear the recordings here.
      </p>
      <h1>{formatDay(new Date(EXAMPLE.opensAt))}. Mila is eighteen, and all fifteen envelopes are open.</h1>
      <Years open from={EXAMPLE_FIRST_AGE} sealed={EXAMPLE_ANSWERS[0].map((_, i) => EXAMPLE_FIRST_AGE + i)} opensAt={EXAMPLE.opensAt} />
      <QuestionPicker value={question} onChange={setQuestion} />
      <Answers key={question} voices={voices} />
      <div className="act">
        <a className="btn btn-big" href="#/start">Start with your own child</a>
        <p className="muted small">Or practise on yourself first: that envelope opens after one minute.</p>
      </div>
    </section>
  )
}

export function QuestionPicker({ value, onChange }: { value: number; onChange: (i: number) => void }) {
  return (
    <fieldset className="questions">
      <legend>The same question, year after year</legend>
      <div className="chips">
        {QUESTIONS.map((q, i) => (
          <label key={q} className={`chip ${value === i ? 'on' : ''}`}>
            <input type="radio" name="question" checked={value === i} onChange={() => onChange(i)} />{q}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
