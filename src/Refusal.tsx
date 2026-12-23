import { useEffect, useState } from 'react'
import { backend, explain } from './lib/backend'
import { formatDay } from './lib/time'

/** Asks the database for the answers in one envelope and shows what it really said. */
export function Refusal({ envelopeId, opensAt }: { envelopeId: string; opensAt: string }) {
  const [reply, setReply] = useState<{ rows?: unknown[]; error?: string; before?: string } | null>(null)
  useEffect(() => {
    let stop = false
    backend().from('answers').select('question,words,audio').eq('envelope_id', envelopeId).then(({ data, error }) => {
      if (stop) return
      const opens = new Date(opensAt)
      const today = opens.getTime() - Date.now() < 86_400_000
      setReply(error ? { error: explain(error) } : { rows: data, before: today ? opens.toLocaleTimeString() : formatDay(opens) })
    })
    return () => { stop = true }
  }, [envelopeId, opensAt])

  if (!reply) return <p className="muted" role="status">Asking the database…</p>
  if (reply.error) return <p className="error" role="alert">{reply.error}</p>
  return (
    <div className="refusal" role="status">
      <code>GET /rest/answers?envelope_id=eq.{envelopeId.slice(0, 4)}…{envelopeId.slice(-4)}</code>
      <code className="reply">{reply.rows?.length ? 'It is open now.' : '[]'}</code>
      {!reply.rows?.length && (
        <p>That was a real request, and an empty list is the real reply. The answers are in the database, and it gives them to nobody before {reply.before}.</p>
      )}
    </div>
  )
}
