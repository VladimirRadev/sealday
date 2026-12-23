import { createClient } from '@aws-amplifygen3/backend-client-js'
import type { Database } from './db.types'

let client: ReturnType<typeof createClient<Database>> | undefined

/** One client per page: anon until sign-in, then it sends the user's JWT on every call. */
export function backend() {
  if (!client) {
    client = createClient<Database>(import.meta.env.AMPLIFY_BACKEND_URL, import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY)
  }
  return client
}

export type Letter = Database['public']['Tables']['letters']['Row']
export type Child = Database['public']['Tables']['children']['Row']
export type SealedEnvelope = Database['public']['Tables']['envelopes']['Row']
/** The name of the row behind a practice envelope, which opens after one minute. */
export const PRACTICE = 'Practice'
export type SealColor = 'crimson' | 'forest' | 'navy' | 'gold' | 'plum'
export const SEAL_COLORS: SealColor[] = ['crimson', 'forest', 'navy', 'gold', 'plum']

/** A sentence a person can act on, from an SDK error. */
export function explain(error: { code?: string; message?: string; status?: number } | null | undefined): string {
  if (!error) return ''
  if (error.status === 0) return "Can't reach the server. Check your connection and try again."
  switch (error.code) {
    case 'INVALID_EMAIL_OR_PASSWORD': return 'That email and password do not match.'
    case 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL': return 'An account with this email exists. Sign in instead.'
    case 'PASSWORD_TOO_SHORT': return 'Use a password of at least 8 characters.'
    case 'WRITE_CONFLICT': return 'The database refused this. The opening day must be in the future, and each year has one envelope.'
    case '42501': return 'You are not allowed to do that.'
    case '22P02': return 'This link does not match any letter.'
    default: return error.message ?? 'Something went wrong. Try again.'
  }
}
