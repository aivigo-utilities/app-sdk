#!/usr/bin/env node
/**
 * aivigo-app: make, try, check and submit an Aivigo utility from a terminal or CI. No dependencies, Node 20 or later.
 *
 *   node aivigo-app.mjs init my-notes                        a new utility from a working example
 *   node aivigo-app.mjs dev    [folder] [--port 4000]       try it on this machine, no account needed
 *   node aivigo-app.mjs check  [folder]                      the automatic checks, without submitting
 *   node aivigo-app.mjs submit [folder] --notes "What is new"
 *
 * check and submit need a test key of the utility in AIVIGO_APP_KEY (Aivigo → For developers → API keys). Send the first
 * version from the web page; the key exists after that. AIVIGO_API_URL is the address shown next to the key.
 */
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

const die = (message) => {
  console.error(message)
  process.exit(1)
}

async function files(dir, under = '') {
  const out = []
  for (const e of (await readdir(path.join(dir, under), { withFileTypes: true })).sort((a, b) =>
    a.name.localeCompare(b.name),
  )) {
    // Never sent: hidden files (.env, .git), packages, and links, which could lead out of the folder.
    if (e.name.startsWith('.') || e.name === 'node_modules' || e.isSymbolicLink()) continue
    const p = under ? `${under}/${e.name}` : e.name
    if (e.isDirectory()) out.push(...(await files(dir, p)))
    else if (p !== 'aivigo-app.json')
      out.push({ path: p, content: (await readFile(path.join(dir, p))).toString('base64') })
  }
  return out
}

async function send(dir, extra) {
  const key = process.env.AIVIGO_APP_KEY ?? ''
  const api = (process.env.AIVIGO_API_URL ?? '').replace(/\/+$/, '')
  if (!key.startsWith('avk_test_'))
    die('Set AIVIGO_APP_KEY to a test key of this utility (it starts with avk_test_).')
  if (!api.startsWith('https://') && !/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(api))
    die('Set AIVIGO_API_URL to the address shown next to your key.')
  const manifest = await readFile(path.join(dir, 'aivigo-app.json'), 'utf8').then(JSON.parse, () =>
    die(`No readable aivigo-app.json in ${dir}`),
  )
  const res = await fetch(`${api}/platform/v1/versions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ manifest, files: await files(dir), ...extra }),
  }).catch((err) => die(`Cannot reach ${api}: ${err.cause?.code ?? err.message}`))
  const answer = await res.json().catch(() => ({}))
  if (!res.ok)
    die(`Not accepted: ${answer.message ?? res.status}${answer.code ? ` (${answer.code})` : ''}`)
  // Each finding carries how to fix it.
  const vi = /^vi\b/i.test(process.env.LANG ?? '')
  for (const f of answer.report ?? []) {
    console.log(
      `${f.level === 'block' ? 'FIX   ' : 'REVIEW'} ${f.rule ? `[${f.rule}] ` : ''}${f.file}${f.line ? `:${f.line}` : ''}  ${f.message}`,
    )
    if (f.fix) console.log(`       → ${vi ? f.fix.vi : f.fix.en}`)
  }
  return answer
}

const [command, ...rest] = process.argv.slice(2)
const at = rest.indexOf('--notes')
const notes = at < 0 ? '' : (rest.splice(at, 2)[1] ?? '')
const portAt = rest.indexOf('--port')
const port = portAt < 0 ? 4000 : Number(rest.splice(portAt, 2)[1])
if (!Number.isInteger(port) || port < 1024 || port > 65534) die('--port takes a number from 1024 to 65534')
const target = rest[0]

if (command === 'init') {
  if (!/^[a-z][a-z0-9-]{2,31}$/.test(target ?? ''))
    die('Give it an id: 3 to 32 of a-z, 0-9 and "-". Example: aivigo-app init my-notes')
  const from = new URL('../examples/notes/', import.meta.url)
  await mkdir(target).catch(() => die(`${target} already exists`))
  for (const f of await readdir(from)) {
    let text = await readFile(new URL(f, from), 'utf8')
    if (f === 'aivigo-app.json') text = text.replace('"id": "quick-notes"', `"id": "${target}"`)
    await writeFile(path.join(target, f), text)
  }
  console.log(
    `${target}/ is ready. Try it: aivigo-app dev ${target}\nChange aivigo-app.json and index.html, then send the folder in at Aivigo → For developers.`,
  )
} else if (command === 'dev') {
  const { startDev } = await import('./simulator/dev.mjs')
  const { url } = await startDev(path.resolve(target ?? '.'), port).catch((err) =>
    die(
      err.code === 'EADDRINUSE'
        ? `Port ${port} or ${port + 1} is in use. Choose another: --port 4100`
        : err.message,
    ),
  )
  console.log(`Open ${url}\nIt reloads when you save. Stop with Ctrl+C.`)
} else if (command === 'check') {
  const { status } = await send(target ?? '.', { check_only: true })
  console.log(
    status === 'checks_passed'
      ? 'Passed. A person still reviews it after you submit.'
      : 'Fix the lines marked FIX.',
  )
  if (status !== 'checks_passed') process.exit(1)
} else if (command === 'submit') {
  if (notes.trim().length < 5) die('Say what is new: --notes "…"')
  const { status } = await send(target ?? '.', { notes })
  console.log(
    status === 'in_review'
      ? 'Submitted. You get a notification when it has been reviewed.'
      : 'Not submitted: fix the lines marked FIX.',
  )
  if (status !== 'in_review') process.exit(1)
} else {
  console.log('aivigo-app init <id> | dev [folder] | check [folder] | submit [folder] --notes "What is new"')
  if (command) process.exit(1)
}
