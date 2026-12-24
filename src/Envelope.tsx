import { formatDay } from './lib/time'

/** Handwriting that grows up: crayon, then pencil, then pen. */
export function Hand({ age, children }: { age: number; children: string }) {
  return <span className={`hand ${age < 7 ? 'crayon' : age < 12 ? 'pencil' : 'pen'} ${children.length < 12 ? 'short' : ''}`}>{children}</span>
}

/** A sound wave. `played` (0 to 1) colours the part that was heard. */
export function Wave({ peaks, played = 0 }: { peaks: number[]; played?: number }) {
  return (
    <svg className="wave" viewBox={`0 0 ${Math.max(peaks.length, 1) * 6} 44`} preserveAspectRatio="xMinYMid meet" aria-hidden>
      {peaks.map((p, i) => {
        const h = Math.max(1, p * 20)
        return <line key={i} x1={i * 6 + 3} x2={i * 6 + 3} y1={22 - h} y2={22 + h} className={i / peaks.length < played ? 'heard' : ''} />
      })}
    </svg>
  )
}

/** The large envelope: a strip of paper stands in it, or it is closed and sealed with the age. */
export function Pocket({ closed, seal, to, note, children }: {
  closed: boolean; seal: string; to: string; note?: string; children: React.ReactNode
}) {
  return (
    <div className={`pocket ${closed ? 'closed' : ''}`}>
      <div className="pocket-back" />
      <div className="pocket-flap" />
      <div className="strip" aria-hidden={closed}>{children}</div>
      <div className="pocket-front"><span><strong>{to}</strong>{note && <small>{note}</small>}</span></div>
      <div className="pocket-flap shut" />
      <div className="seal seal-crimson" aria-hidden>{seal}</div>
    </div>
  )
}

/**
 * One envelope for each year up to seventeen, then the birthday that opens them.
 * An envelope that is closed can be picked, which is how somebody tries to listen.
 */
export function Years({ from, sealed, opensAt, open = false, picked, onPick }: {
  from: number; sealed: number[]; opensAt: string; open?: boolean; picked?: number; onPick?: (age: number) => void
}) {
  const ages = Array.from({ length: 18 - from }, (_, i) => from + i)
  return (
    <ol className="years" style={{ '--n': ages.length } as React.CSSProperties}>
      {ages.map((age, i) => {
        const has = sealed.includes(age)
        const small = has && <span className={`envelope ${open ? 'is-open' : ''}`}><span className="flap" /><span className="seal seal-crimson">{age}</span></span>
        return (
          <li key={age} style={{ '--i': i } as React.CSSProperties}>
            {!has ? <span className="to-come"><span>{age}</span></span>
              : onPick ? <button type="button" aria-pressed={picked === age} aria-label={`The envelope of age ${age}: try to listen`} onClick={() => onPick(age)}>{small}</button>
              : small}
          </li>
        )
      })}
      <li className="eighteen" style={{ '--i': ages.length } as React.CSSProperties}>
        <strong>18</strong><small>{formatDay(new Date(opensAt))}</small>
      </li>
    </ol>
  )
}
