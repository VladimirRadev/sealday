import { useRef, useState } from 'react'
import { Hand, Wave } from './Envelope'

export type Voice = { label: string; age: number; words: string | null; peaks: number[]; seconds?: number; url?: string }

/** Answers under each other, each as a sound wave with the words beside it. The ones with sound can be played in a row. */
export function Answers({ voices }: { voices: Voice[] }) {
  const audio = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState<{ i: number; all: boolean; at: number } | null>(null)

  const play = (i: number, all: boolean) => {
    const el = audio.current
    if (!el || !voices[i]?.url) return
    el.src = voices[i].url
    el.play().then(() => setPlaying({ i, all, at: 0 }), () => setPlaying(null))
  }
  const stop = () => { audio.current?.pause(); setPlaying(null) }
  const next = () => {
    const i = playing?.all ? voices.findIndex((v, j) => j > playing.i && v.url) : -1
    if (i < 0) setPlaying(null); else play(i, true)
  }
  const withSound = voices.filter((v) => v.url).length

  return (
    <>
      <audio ref={audio} onEnded={next}
        onTimeUpdate={(e) => { const at = e.currentTarget.currentTime; setPlaying((p) => p && { ...p, at }) }} />
      {withSound > 1 && (
        <button className="btn btn-big" onClick={() => (playing ? stop() : play(voices.findIndex((v) => v.url), true))}>
          {playing ? 'Stop' : 'Hear them one after another'}
        </button>
      )}
      <ol className="answers">
        {voices.map((v, i) => {
          const on = playing?.i === i
          return (
            <li key={v.label} className={on ? 'on' : ''} style={{ '--i': i } as React.CSSProperties}>
              <span className={v.label === String(v.age) ? 'when' : 'asked'}>{v.label}</span>
              {v.url && (
                <button className="play" onClick={() => (on ? stop() : play(i, false))} aria-label={`${on ? 'Stop' : 'Play'} ${v.label}`}>
                  <svg viewBox="0 0 24 24" aria-hidden>{on ? <path d="M6 5h4v14H6zM14 5h4v14h-4z" /> : <path d="M7 4l13 8-13 8z" />}</svg>
                </button>
              )}
              {v.peaks.length > 0 && <Wave peaks={v.peaks} played={on && v.seconds ? playing.at / v.seconds : 0} />}
              {v.words && <Hand age={v.age}>{v.words}</Hand>}
            </li>
          )
        })}
      </ol>
    </>
  )
}
