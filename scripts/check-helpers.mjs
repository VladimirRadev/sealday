// Shared by the check scripts: throwaway users, PASS/FAIL lines and the verdict.
import { createClientFromEnv } from '@aws-amplifygen3/backend-client-js'

export { createClientFromEnv }

const password = process.env.CHECK_PASSWORD
if (!password) throw new Error('set CHECK_PASSWORD to a throwaway password')

const results = []
export function check(name, ok, detail = '') {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`)
}

export async function user(tag, name = `Check ${tag}`) {
  const backend = createClientFromEnv() // in Node each client is its own session
  const email = `check-${tag}-${Date.now()}@example.com`
  console.log('test user:', email)
  for (const r of [
    await backend.auth.signUp.email({ email, password, name }),
    await backend.auth.signIn.email({ email, password }),
  ]) if (r.error) throw new Error(`${tag}: ${r.error.message}`)
  return backend
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export function finish() {
  const failed = results.filter((r) => !r.ok).length
  console.log(`\n${results.length - failed}/${results.length} checks passed`)
  process.exitCode = failed ? 1 : 0
}
