import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { appendFile, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import http from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { startDev } from '../cli/simulator/dev.mjs'

const cli = new URL('../cli/aivigo-app.mjs', import.meta.url).pathname
let home, dir, dev
const run = (...args) =>
  new Promise((resolve) =>
    execFile(process.execPath, [cli, ...args], { cwd: home, env: { PATH: process.env.PATH } }, (err, out, bad) =>
      resolve({ code: err?.code ?? 0, text: out + bad }),
    ),
  )
/** Plain requests: fetch would tidy the path and the Host header. */
const get = (base, url, headers = {}) =>
  new Promise((resolve, reject) => {
    const { port } = new URL(base)
    http
      .get({ host: '127.0.0.1', port, path: url, headers: { host: `localhost:${port}`, ...headers } }, (res) => {
        let body = ''
        res.on('data', (d) => (body += d)).on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }))
      })
      .on('error', reject)
  })

before(async () => {
  home = await mkdtemp(path.join(tmpdir(), 'aivigo-app-'))
  dir = path.join(home, 'my-notes')
  assert.equal((await run('init', 'my-notes')).code, 0)
  dev = await startDev(dir, 0)
})
after(async () => {
  dev?.close()
  await rm(home, { recursive: true, force: true })
})

test('init makes a utility with its own id and never overwrites one', async () => {
  assert.equal(JSON.parse(await readFile(path.join(dir, 'aivigo-app.json'), 'utf8')).id, 'my-notes')
  assert.equal((await run('init', 'my-notes')).code, 1)
  assert.equal((await run('init', '../out')).code, 1)
})

test('the page runs under the rules Aivigo applies', async () => {
  const page = await get(dev.pageUrl, '/')
  assert.equal(page.status, 200)
  assert.match(page.headers['content-security-policy'], /script-src 'self';/)
  assert.match(page.headers['content-security-policy'], new RegExp(`frame-ancestors ${dev.url}$`))
  assert.match((await get(dev.pageUrl, '/_aivigo/bridge-v1.js')).body, /window\.aivigo/)
  assert.match((await get(dev.pageUrl, '/_aivigo/theme-v1.css')).body, /--aivigo-bg/)
})

test('nothing outside the folder, hidden or linked is served', async () => {
  await writeFile(path.join(home, 'secret.txt'), 'secret')
  await writeFile(path.join(dir, '.env'), 'secret')
  await symlink(path.join(home, 'secret.txt'), path.join(dir, 'link.txt'))
  for (const url of ['/../secret.txt', '/%2e%2e/secret.txt', '/.env', '/link.txt', '/%'])
    assert.equal((await get(dev.pageUrl, url)).status, 404, url)
})

test('only localhost is answered', async () => {
  assert.equal((await get(dev.pageUrl, '/', { host: 'evil.example' })).status, 403)
  assert.equal((await get(dev.url, '/manifest', { host: 'evil.example' })).status, 403)
})

test('a saved file reloads the page', async () => {
  const { port } = new URL(dev.url)
  // Changes of the tests before this one are told first.
  await new Promise((r) => setTimeout(r, 400))
  const changed = new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/changes', headers: { host: `localhost:${port}` } }, (res) => {
      res.once('data', () => appendFile(path.join(dir, 'style.css'), '\n').catch(reject))
      res.on('data', (d) => {
        if (!String(d).includes('data: change')) return
        req.destroy()
        resolve()
      })
    })
    req.on('error', reject)
    setTimeout(() => reject(new Error('no reload')), 5000).unref()
  })
  await changed
})

test('check and submit ask for a test key', async () => {
  assert.match((await run('check', 'my-notes')).text, /AIVIGO_APP_KEY/)
  assert.match((await run('submit', 'my-notes')).text, /--notes/)
})
