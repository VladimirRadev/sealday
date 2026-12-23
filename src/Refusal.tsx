import { useEffect, useState } from 'react'
import { backend, explain } from './lib/backend'
import { formatDay } from './lib/time'

/** Asks the database for all answers of a child and shows what it really said. */
export function Refusal({ childId, opensAt }: { childId: string; opensAt: string }) {
  const [reply, setReply] = useState<{ rows?: unknown[]; error?: string; before?: string } | null>(null)
  useEffect(() => {
    let stop = false
    backend().rpc('open_answers', { p_child_id: childId }).then(({ data, error }) => {
      if (stop) return
      const opens = new Date(opensAt)
      const today = opens.getTime() - Date.now() < 86_400_000
      setReply(error ? { error: explain(error) } : { rows: data, before: today ? opens.toLocaleTimeString() : formatDay(opens) })
    })
    return () => { stop = true }
  }, [childId, opensAt])

  if (!reply) return <p className="muted" role="status">Asking the database…</p>
  if (reply.error) return <p className="error" role="alert">{reply.error}</p>
  return (
    <div className="refusal" role="status">
      <code>POST /rest/rpc/open_answers (child {childId.slice(0, 4)}…{childId.slice(-4)})</code>
      <code className="reply">{reply.rows?.length ? 'It is open now.' : '[]'}</code>
      {!reply.rows?.length && (
        <p>That was a real request, and an empty list is the real reply. The answers are in the database, and it gives them to nobody before {reply.before}.</p>
      )}
    </div>
  )
}
