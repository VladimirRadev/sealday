// End-to-end check of the time lock through the Data API, as real users (never as admin SQL).
// Run against the local stack or a preview deployment, never production:
//   AMPLIFY_BACKEND_URL=http://localhost:3001 AMPLIFY_BACKEND_PUBLISHABLE_KEY=hpk_v1.local \
//   CHECK_PASSWORD="$(openssl rand -base64 18)" node scripts/check-seal.mjs
// It signs up three throwaway users and prints their emails; delete them afterwards with
//   aws amplifygen3 local backend user delete --email <email> --yes
import { createClientFromEnv } from '@aws-amplifygen3/backend-client-js'

const password = process.env.CHECK_PASSWORD
if (!password) throw new Error('set CHECK_PASSWORD to a throwaway password')

const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`)
}

async function user(tag, name = `Check ${tag}`) {
  const backend = createClientFromEnv() // in Node each client is its own session
  const email = `check-${tag}-${Date.now()}@example.com`
  console.log('test user:', email)
  for (const r of [
    await backend.auth.signUp.email({ email, password, name }),
    await backend.auth.signIn.email({ email, password }),
  ]) if (r.error) throw new Error(`${tag}: ${r.error.message}`)
  return backend
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const LOCK_SECONDS = 6

const a = await user('author')
const b = await user('recipient')
const c = await user('stranger', 'S'.repeat(120)) // a sign-up name longer than a letter may carry
const anon = createClientFromEnv()

const { data: now } = await a.rpc('server_now')
const openAt = new Date(new Date(now).getTime() + LOCK_SECONDS * 1000).toISOString()
const secret = `Dear B, this was sealed at ${now}.`

const sealed = await a.rpc('seal_letter', {
  p_title: 'For your 18th', p_body: secret, p_open_at: openAt, p_recipient_label: 'B, at 18', p_seal_color: 'navy',
})
check('author seals a letter (envelope + body in one call)', !sealed.error && typeof sealed.data === 'string', sealed.error?.message)
const id = sealed.data

try {
  const env = await a.from('letters').select('id, title, author_name, claim_token').eq('id', id)
  check('author sees the envelope at once', env.data?.length === 1 && env.data[0].author_name === 'Check author')
  const token = env.data?.[0]?.claim_token

  const early = await a.from('letter_bodies').select('body').eq('letter_id', id)
  check('author cannot read the body before open_at', !early.error && early.data.length === 0)

  const redate = await a.from('letters').update({ open_at: new Date(0).toISOString() }).eq('id', id).select()
  check('author cannot re-date a sealed letter', !!redate.error || redate.data?.length === 0, redate.error?.code)

  const past = await a.rpc('seal_letter', { p_title: 'x', p_body: 'x', p_open_at: new Date(Date.now() - 60_000).toISOString() })
  check('a letter that opens in the past is refused', !!past.error, past.error?.code)

  const long = await c.rpc('seal_letter', { p_title: 'x', p_body: 'x', p_open_at: openAt })
  const longEnv = await c.from('letters').select('author_name').eq('id', long.data)
  check('a 120-character sign-up name is cut to 80 on the envelope', longEnv.data?.[0]?.author_name.length === 80, long.error?.message)
  await c.from('letters').delete().eq('id', long.data)

  const forge = await a.from('letters').insert({ title: 'x', open_at: openAt, author_name: 'Someone else' })
  check('author_name cannot be forged by the client', !!forge.error, forge.error?.code)

  check('stranger sees nothing before the claim', (await b.from('letters').select('id').eq('id', id)).data?.length === 0)

  const peek = await anon.rpc('peek_letter', { p_token: token })
  const p = peek.data?.[0]
  check('signed-out peek shows the envelope only', !!p && p.recipient_label === 'B, at 18' && !('title' in p) && !('body' in p) && p.claimed === false)

  const own = await a.rpc('claim_letter', { p_token: token })
  check('author cannot claim their own letter', own.data === null)

  const claim = await b.rpc('claim_letter', { p_token: token })
  check('recipient claims the letter with the link', claim.data === id, claim.error?.message)

  const steal = await c.rpc('claim_letter', { p_token: token })
  check('a third user cannot take a claimed letter', steal.data === null)
  check('third user still sees nothing', (await c.from('letters').select('id').eq('id', id)).data?.length === 0)

  check('recipient sees the envelope after claiming', (await b.from('letters').select('id').eq('id', id)).data?.length === 1)
  const bEarly = await b.from('letter_bodies').select('body').eq('letter_id', id)
  check('recipient cannot read the body before open_at', !bEarly.error && bEarly.data.length === 0)

  const insertBody = await b.from('letter_bodies').insert({ letter_id: id, body: 'tampered' })
  check('recipient cannot write a body into the letter', !!insertBody.error, insertBody.error?.code)

  await sleep(LOCK_SECONDS * 1000 + 1500)

  const bOpen = await b.from('letter_bodies').select('body').eq('letter_id', id)
  check('after open_at the recipient reads the body', bOpen.data?.[0]?.body === secret)
  const aOpen = await a.from('letter_bodies').select('body').eq('letter_id', id)
  check('after open_at the author reads the body', aOpen.data?.[0]?.body === secret)
  const cOpen = await c.from('letter_bodies').select('body').eq('letter_id', id)
  check('after open_at the stranger still reads nothing', !cOpen.error && cOpen.data.length === 0)
  const anonOpen = await anon.from('letter_bodies').select('body').eq('letter_id', id)
  check('signed out reads nothing', !!anonOpen.error || anonOpen.data.length === 0, anonOpen.error?.code)
} finally {
  if (id) await a.from('letters').delete().eq('id', id) // the body goes with it (on delete cascade)
}

const failed = results.filter((r) => !r.ok).length
console.log(`\n${results.length - failed}/${results.length} checks passed`)
process.exitCode = failed ? 1 : 0
