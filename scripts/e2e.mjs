// The whole idea in a real browser against the real local backend:
//   chrome --headless=new --mute-audio --remote-debugging-port=9222 --use-fake-device-for-media-stream
//   node scripts/e2e.mjs http://localhost:5173 <folder for screenshots>
// The birthday page is driven with the space bar only. The fake microphone beeps; nothing plays aloud.
import { mkdirSync, writeFileSync } from 'node:fs'

const [site, folder] = process.argv.slice(2)
const chrome = process.env.CHROME ?? 'http://127.0.0.1:9222'
mkdirSync(folder, { recursive: true })
const results = []
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`) }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const tab = await (await fetch(`${chrome}/json/new?about:blank`, { method: 'PUT' })).json()
const ws = new WebSocket(tab.webSocketDebuggerUrl)
await new Promise((r) => { ws.onopen = r })
let id = 0
const waiting = new Map()
ws.onmessage = (m) => {
  const d = JSON.parse(m.data)
  if (d.id) waiting.get(d.id)(d)
  if (d.method === 'Runtime.exceptionThrown') check('no error on the page', false, d.params.exceptionDetails.exception?.description?.slice(0, 200))
}
const send = (method, params = {}) => new Promise((r) => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })) })
const js = async (expression) => {
  const { result } = await send('Runtime.evaluate', { expression: `(async () => { ${expression} })()`, awaitPromise: true, returnByValue: true, userGesture: true })
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description)
  return result.result.value
}
const text = () => js('return document.querySelector("main")?.innerText ?? ""')
const until = async (what, seconds = 15) => {
  for (let i = 0; i < seconds * 5; i++) { if ((await text()).includes(what)) return true; await sleep(200) }
  return false
}
const press = (label) => js(`const b = [...document.querySelectorAll('button, a')].find((x) => x.textContent.includes(${JSON.stringify(label)})); if (!b) throw new Error('no button: ' + ${JSON.stringify(label)}); b.click()`)
const fill = (n, value) => js(`const el = document.querySelectorAll('form input')[${n}]; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event('input', { bubbles: true }))`)
const space = async () => {
  const key = { key: ' ', code: 'Space', windowsVirtualKeyCode: 32 }
  await send('Input.dispatchKeyEvent', { type: 'keyDown', text: ' ', ...key })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', ...key })
  await sleep(250)
}
const big = () => js('return document.querySelector(".birthday .btn-big").textContent')
const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 })
const shot = async (name) => {
  for (const [w, h] of [[1280, 800], [390, 844]]) {
    await size(w, h); await sleep(300)
    const wide = await js('return document.documentElement.scrollWidth')
    if (wide > w) check(`${name} fits ${w} pixels`, false, `${wide} wide`)
    const { result } = await send('Page.captureScreenshot', { format: 'png' })
    writeFileSync(`${folder}/${name}-${w}.png`, Buffer.from(result.data, 'base64'))
  }
  await size(1280, 800)
}
const goTo = async (hash) => { await js(`location.hash = ${JSON.stringify(hash)}`); await sleep(400) }

await send('Page.enable'); await send('Runtime.enable')
await send('Emulation.setFocusEmulationEnabled', { enabled: true })
await send('Browser.grantPermissions', { permissions: ['audioCapture'], origin: site })
await size(1280, 800)
await send('Page.navigate', { url: site })

// 1. A visitor without an account.
check('the first screen says what this is', await until('She has something to tell herself at eighteen', 30))
await shot('1-first')
await press('Close the envelope'); await sleep(1800)
await shot('2-closed')
await press('Try to listen')
check('without an account the lock answers with an empty list', await until('an empty list is the real reply') && (await text()).includes('[]'))
await shot('3-refused')
await press('Go to the morning')
check('the example opens all fifteen years', await until('Mila is eighteen') && (await js('return document.querySelectorAll(".answers li").length')) === 15)
check('the example says that it is made up', (await text()).includes('Mila is a made-up example'))
await sleep(1800); await shot('4-example')

// 2. A parent.
await goTo('/start')
await fill(0, 'Mira'); await fill(1, `e2e-${Date.now()}@example.com`); await fill(2, `pw-${Math.random().toString(36).slice(2)}`)
await press('Create account')
check('sign-up leads to the form for the child', await until('Whose voice is it?'))
const today = new Date()
await fill(0, 'Lena'); await fill(1, `${today.getFullYear() - 4}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(Math.min(today.getDate(), 28)).padStart(2, '0')}`)
await js('document.querySelector("form input[type=checkbox]").click()')
check('the form names the opening day', await until(`${today.getFullYear() + 14} at 07:00`))
await press('Make the shelf')
check('the shelf is there', await until('Ask Lena the five questions'))
await press('Ask Lena'); await until('What do you want to be?')

// 3. The birthday, with the space bar only.
await js('document.querySelector(".birthday .btn-big").focus()')
const labels = []
for (let q = 0; q < 5; q++) {
  labels.push(await big()); await space(); await sleep(1500)
  labels.push(await big())
  if (q === 0) await shot('5-recording')
  await space()
  if (q === 4) await space() // a double tap on Stop: it must not close the envelope
  await sleep(q === 4 ? 1200 : 400)
  labels.push(await big())
  if (q < 4) await space()
}
// The network fails at the worst moment: the answers stay, and the same button works a moment later.
await send('Network.enable')
await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
await space()
check('without a network the answers stay on the page', await until('Your answers are still on this page', 60))
await js('window.confirm = (q) => { window.asked = q; return false }')
await goTo('/')
check('leaving with answers that are not sealed asks first', await js('return location.hash.startsWith("#/ask/") && window.asked.includes("will be lost")') && (await text()).includes('Your answers are still on this page'))
await send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
await js('document.querySelector(".birthday .btn-big").focus()')
await space()
check('one button leads through all five questions', labels.join('|') === [...Array(4).fill('Record the answer|Stop|Next question'), 'Record the answer|Stop|Close the envelope'].join('|'), labels.join(', '))
check('the envelope closes', await until('Closed. Nobody can listen again'))
await sleep(1800); await shot('6-sealed')
await space()
check('the parent asks for it and gets an empty list', await until('an empty list is the real reply') && (await text()).includes('[]'))
await press('Go to the shelf')
check('the shelf says when the next one is due', await until('The envelope of this year is closed. The next one waits for'))
await shot('7-shelf')

// 4. A practice envelope: record, wait for the real date, listen.
await goTo('/practice')
await js('document.querySelector(".birthday .btn-big").focus()')
for (let q = 0; q < 5; q++) { await space(); await sleep(1800); await space(); await sleep(1200); await space() }
check('the practice envelope closes', await until('It opens in 00:0'))
await sleep(1000); await space()
check('it is locked during its minute', await until('an empty list is the real reply'))
await goTo('/')
check('after its minute the envelope opens by itself, with all five recordings', await js('for (let i = 0; i < 400; i++) { if (document.querySelectorAll(".answers .play").length === 5) return true; await new Promise((r) => setTimeout(r, 200)) } return false'))
await sleep(600); await shot('8-opened')
await js('document.querySelector(".answers .play").click()'); await sleep(1200)
const heard = await js('const a = document.querySelector("audio"); const sound = await (await fetch(a.src)).blob(); return { at: a.currentTime, error: a.error?.message ?? null, type: sound.type, bytes: sound.size, wave: document.querySelectorAll(".answers .wave line").length }')
check('the recording plays, and its wave is drawn from the sound', heard.at > 0.5 && !heard.error && heard.wave === 5 * 48, JSON.stringify(heard))

// A recorder that delivers nothing (seen with a two-channel stream in Chrome's mp4 encoder): say so, and use another format the next time.
await goTo('/practice'); await sleep(300)
await js(`const Real = MediaRecorder; let broken
  window.MediaRecorder = class extends Real {
    constructor(stream, options) { super(stream, options); broken ??= options.mimeType; if (options.mimeType === broken) Object.defineProperty(this, 'ondataavailable', { set() {} }) }
  }`)
await press('Record the answer'); await sleep(1800); await press('Stop')
check('an empty recording is not called too short', await until('The sound did not arrive') && !(await text()).includes('too short'))
await press('Record the answer'); await sleep(1800); await press('Stop')
check('the next try records in another format', await until('seconds recorded'))
await js('window.confirm = (q) => { window.question = q; return true }')
await goTo('/')
check('the page asks before it loses a recording', (await js('return window.question ?? ""')).includes('they will be lost') && await js('return !document.querySelector(".birthday")'))

// 5. When the microphone is refused, and the letters that were there before.
await send('Browser.setPermission', { permission: { name: 'microphone' }, setting: 'denied', origin: site })
await goTo('/practice'); await sleep(300)
await press('Record the answer')
check('a refused microphone is explained, and writing is the other way in', await until('The browser did not let us use the microphone') && await js('return !!document.querySelector("textarea")'))
await shot('9-refused-microphone')
await goTo('/letters')
check('the letters still work', await until('Open me in a minute'))

// 6. The same birthday in two windows: the second one is refused, and it must not say that its answers are sealed.
await js('window.confirm = () => true')
await goTo('/'); await press('Add another child'); await sleep(300)
await fill(0, 'Nina'); await fill(1, `${today.getFullYear() - 6}-01-15`)
await js('document.querySelector("form input[type=checkbox]").click()'); await sleep(200)
await press('Make the shelf'); await until('Ask Nina'); await press('Ask Nina'); await until('What do you want to be?')
const second = await js(`
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const other = document.createElement('iframe'); other.src = location.href; document.body.append(other); await sleep(4000)
  const button = (doc, label) => [...doc.querySelectorAll('.birthday button')].find((x) => x.textContent.includes(label))
  const answer = async (doc, words) => {
    for (let i = 0; i < 4; i++) { button(doc, 'Skip').click(); await sleep(200) }
    button(doc, 'Write the answer down').click(); await sleep(200)
    const el = doc.querySelector('textarea')
    Object.getOwnPropertyDescriptor(doc.defaultView.HTMLTextAreaElement.prototype, 'value').set.call(el, words)
    el.dispatchEvent(new doc.defaultView.Event('input', { bubbles: true })); await sleep(200)
  }
  await answer(document, 'from the first window'); await answer(other.contentDocument, 'from the second window')
  button(other.contentDocument, 'Close the envelope').click(); await sleep(4000)
  const closed = other.contentDocument.querySelector('h1').textContent
  other.remove()
  button(document, 'Close the envelope').click(); await sleep(3000)
  return { closed, page: document.querySelector('main').innerText }`)
check('two windows on one birthday: the refused one keeps its answers', second.closed.startsWith('Closed.') && second.page.includes('Your answers are still on this page') && !second.page.includes('Closed.'), second.closed)
await goTo('/'); await until('Nina, six years old')
const nina = await js('return [...document.querySelectorAll(".shelf")].find((x) => x.innerText.includes("Nina")).innerText')
check('a year that is closed has no button to ask again', nina.includes('The envelope of this year is closed') && !nina.includes('Ask Nina'))

// 7. The parent can take everything back.
await goTo('/'); await until('Delete everything')
await js('window.confirm = () => true')
await press('Delete everything')
check('delete everything leaves an empty shelf', await until('Whose voice is it?') && !(await text()).includes('Lena'))

ws.close()
await fetch(`${chrome}/json/close/${tab.id}`)
console.log(`\n${results.filter(Boolean).length}/${results.length} browser checks passed`)
process.exitCode = results.every(Boolean) ? 0 : 1
