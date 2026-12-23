// End-to-end check of the yearly envelopes through the Data API, as real users (never as admin SQL):
// before the eighteenth birthday nobody gets a recording or its words, the parent included.
// Run it like check-seal.mjs, against the local stack or a preview deployment, never production.
import { ageAt } from '../src/lib/time.ts'
import { check, createClientFromEnv, finish, sleep, user } from './check-helpers.mjs'

const LOCK_SECONDS = 8
const EXAMPLE = '00000000-0000-4000-8000-000000002041'

const parent = await user('parent')
const stranger = await user('stranger')
const anon = createClientFromEnv()

const { data: now } = await parent.rpc('server_now')
const started = Date.now()
/** A moment `ms` after now, on the database's clock. */
const at = (ms) => new Date(new Date(now).getTime() + Date.now() - started + ms).toISOString()
// 07:00 UTC on the 18th birthday of a child who turned `age` 100 days ago.
const eighteenth = (age) => {
  const d = new Date(new Date(now).getTime() - 100 * 86_400_000)
  d.setUTCHours(7, 0, 0, 0)
  d.setUTCFullYear(d.getUTCFullYear() + 18 - age)
  return d.toISOString()
}

// 40 kB of bytes stand in for a recording: every value from 0 to 255, so that a wrong encoding shows.
const hex = Buffer.from(Array.from({ length: 40_000 }, (_, i) => (i * 7) % 256)).toString('hex')
const answers = [
  { question_no: 1, question: 'What do you want to be?', words: 'A bus.', audio: hex, audio_type: 'audio/webm' },
  { question_no: 2, question: 'What makes you laugh?', words: 'The spoon.' },
]
const empty = (r) => !r.error && r.data.length === 0
const refused = (r) => !!r.error
const noRight = (r) => r.error?.code === '42501'
const ask = (backend, child, question) => backend.rpc('open_answers', { p_child_id: child, ...(question && { p_question_no: question }) })
const addChild = async (backend, name, opens_at) => {
  const r = await backend.from('children').insert({ name, opens_at }).select()
  if (r.error) console.log(`could not add ${name}: ${r.error.code} ${r.error.message}`)
  return r.data?.[0]?.id ?? null
}

// A shelf that opens in 15 years, and one that opens in a few seconds.
const lena = await addChild(parent, 'Lena', eighteenth(3))
check('a parent adds a child', !!lena)
const first = await parent.rpc('seal_envelope', { p_child_id: lena, p_answers: answers })
check('the parent closes an envelope with a recording and words', !first.error && !!first.data, first.error?.message)

const shelf = await parent.from('envelopes').select('id, age, sealed_at').eq('child_id', lena)
check('the envelope is on the shelf at once, with the age counted by the database', shelf.data?.length === 1 && shelf.data[0].age === 3, `age ${shelf.data?.[0]?.age}`)

const quickOpens = at(LOCK_SECONDS * 1000)
const quick = await addChild(parent, 'Quick', quickOpens)
const sealed = await parent.rpc('seal_envelope', { p_child_id: quick, p_answers: answers })
const id = sealed.data

// 1. Before the date: every way to ask.
check('BEFORE: the parent gets no recording and no words', empty(await ask(parent, quick)))
check('BEFORE: the same for one question', empty(await ask(parent, quick, 1)))
check('BEFORE: the same for the shelf that opens in 15 years', empty(await ask(parent, lena)))
check('BEFORE: another user gets nothing', empty(await ask(stranger, quick)))
check('BEFORE: signed out gets nothing', empty(await ask(anon, quick)))
// Row level security alone would not be enough: Postgres may compare a text column before it looks at the policy, and
// then the response time says whether a guess was right. So nobody may touch the table at all. (The Data API refuses
// estimated counts by itself, with COUNT_NOT_SUPPORTED.)
for (const [who, backend] of [['the parent', parent], ['another user', stranger], ['signed out', anon]]) {
  const answersTable = () => backend.from('answers')
  const tries = [
    await answersTable().select('words'),
    await answersTable().select('envelope_id').gt('words', 'A'),
    await answersTable().select('envelope_id', { count: 'exact', head: true }).eq('question_no', 1),
    await answersTable().select('envelope_id', { count: 'planned' }).eq('words', 'A bus.'),
    await backend.from('envelopes').select('id, answers(question_no)'),
    await backend.from('envelopes').select('id, answers!inner(question_no)').gte('answers.words', 'A'),
  ]
  check(`the table of answers is closed to ${who}, also for filters, counts and embedding`, tries.every((t) => noRight(t) || t.error?.code === 'COUNT_NOT_SUPPORTED'), tries.map((t) => t.error?.code ?? 'answered').join(' '))
}

// 2. The date and the contents cannot be changed.
const past = at(-60_000)
check('the opening date cannot be moved', refused(await parent.from('children').update({ opens_at: past }).eq('id', lena).select()))
check('an envelope cannot be moved to a child whose date is sooner', refused(await parent.from('envelopes').update({ child_id: quick }).eq('id', first.data).select()))
check('an answer cannot be changed', refused(await parent.from('answers').update({ words: 'x' }).eq('envelope_id', id).select()))
const extra = { envelope_id: id, question_no: 3, question: 'q', words: 'slipped in' }
check('nothing can be slipped into a closed envelope', refused(await parent.from('answers').insert(extra)))
check('nothing can be overwritten in a closed envelope', refused(await parent.from('answers').upsert({ ...extra, question_no: 1 })))
check('one envelope a year: a second one for the same age is refused', refused(await parent.rpc('seal_envelope', { p_child_id: lena, p_answers: answers })))
check('an empty envelope cannot be put on the shelf by hand', noRight(await parent.from('envelopes').insert({ child_id: lena, age: 9 })))
check('a child who is eighteen already is refused', refused(await parent.from('children').insert({ name: 'x', opens_at: past })))
check('a date more than 18 years ahead is refused', refused(await parent.from('children').insert({ name: 'x', opens_at: at(20 * 366 * 86_400_000) })))
check('a child cannot be given to somebody else', refused(await parent.from('children').insert({ name: 'x', opens_at: at(60_000), parent_id: null })))

// 3. Bad envelopes leave nothing behind.
const nina = await addChild(parent, 'Nina', eighteenth(5))
const bad = async (a) => refused(await parent.rpc('seal_envelope', { p_child_id: nina, p_answers: a }))
check('an empty envelope is refused', await bad([]))
check('a recording over 600 kB is refused', await bad([{ ...answers[0], audio: 'ab'.repeat(600_001) }]))
check('a type that is not sound is refused', await bad([{ ...answers[0], audio_type: 'text/html' }]))
check('a refused envelope leaves nothing behind', empty(await parent.from('envelopes').select('id').eq('child_id', nina)))

// 4. Other people.
check('another user does not see the child', empty(await stranger.from('children').select('*').eq('id', lena)))
check('another user does not see the envelope', empty(await stranger.from('envelopes').select('*').eq('child_id', lena)))
check('another user cannot close an envelope for the child', refused(await stranger.rpc('seal_envelope', { p_child_id: lena, p_answers: answers })))
await stranger.from('children').delete().eq('id', lena)
await stranger.from('envelopes').delete().eq('id', first.data)
check('another user cannot delete the child or the envelope', (await parent.from('envelopes').select('id').eq('child_id', lena)).data?.length === 1)
check('signed out cannot close an envelope', refused(await anon.rpc('seal_envelope', { p_child_id: lena, p_answers: answers })))

// 5. The made-up example that a visitor without an account tries.
const visible = await anon.from('children').select('*')
check('signed out sees the made-up example and nobody else', visible.data?.length === 1 && visible.data[0].id === EXAMPLE)
check('signed out sees its closed envelope', (await anon.from('envelopes').select('id').eq('child_id', EXAMPLE)).data?.length === 1)
check('BEFORE: signed out gets no answers of the example', empty(await ask(anon, EXAMPLE)))
await parent.from('children').delete().eq('id', EXAMPLE)
check('nobody can delete the example', (await anon.from('children').select('id')).data?.length === 1)
check('nobody can add to the example', refused(await parent.rpc('seal_envelope', { p_child_id: EXAMPLE, p_answers: answers })))

// 6. After the date.
await sleep(Math.max(0, new Date(quickOpens) - new Date(at(0))) + 1500)
const open = await ask(parent, quick)
check('AFTER: the parent gets the words', open.data?.[0]?.words === 'A bus.' && open.data?.length === 2, open.error?.message)
check('AFTER: the recording comes back byte for byte', open.data?.[0]?.audio === `\\x${hex}`)
check('AFTER: one question gives one answer', (await ask(parent, quick, 2)).data?.map((a) => a.words).join() === 'The spoon.')
check('AFTER: another user still gets nothing', empty(await ask(stranger, quick)))
check('AFTER: signed out still gets nothing', empty(await ask(anon, quick)))
check('AFTER: the other child\'s envelope is still closed', empty(await ask(parent, lena)))
await parent.from('envelopes').delete().eq('id', id)
check('AFTER: no new envelope can be closed', refused(await parent.rpc('seal_envelope', { p_child_id: quick, p_answers: answers })))

// 7. Limits and deleting. CI also counts the rows that are left in the database.
await parent.from('envelopes').delete().eq('id', first.data)
check('the parent can burn one envelope', empty(await parent.from('envelopes').select('id').eq('child_id', lena)))
const many = (n) => Array.from({ length: n }, (_, i) => ({ name: `Child ${i}`, opens_at: at(60_000) }))
check('one account cannot fill the database: 12 children at most, also in one request', refused(await parent.from('children').insert(many(10))) && !(await parent.from('children').insert(many(9))).error)
await parent.from('children').delete().not('parent_id', 'is', null)
check('the parent can delete everything', empty(await parent.from('envelopes').select('id').neq('child_id', EXAMPLE)))

// 8. The browser shows the age that the database will write on the envelope. 29 February and 1 March are the hard ones.
const wrong = []
for (const day of ['2041-04-02T07:00:00Z', '2044-03-01T05:00:00Z', '2044-03-01T07:00:00Z', '2042-02-28T15:00:00Z', '2044-02-29T18:00:00Z', '2041-01-01T02:00:00Z']) {
  for (const when of ['2027-02-28T21:59:00Z', '2027-02-28T22:01:00Z', '2028-02-28T23:00:00Z', '2028-02-29T12:00:00Z', '2030-03-01T00:00:00Z', '2030-04-01T23:59:00Z', '2030-04-02T00:00:00Z', '2030-12-31T19:00:00Z']) {
    const { data } = await parent.rpc('age_at', { p_opens_at: day, p_at: when })
    if (data !== ageAt(day, Date.parse(when))) wrong.push(`${day} at ${when}: database ${data}, browser ${ageAt(day, Date.parse(when))}`)
  }
}
check('the browser and the database agree about the age in 48 hard cases', wrong.length === 0, wrong.join('; '))

finish()
