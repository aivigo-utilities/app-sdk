/**
 * `aivigo-app dev`: tries a page on this machine, in a frame that behaves like Aivigo's. Two addresses, so the page is on
 * another origin than the frame around it, as it is in Aivigo. Only this machine can open them. Nothing is sent out.
 */
import { watch } from 'node:fs'
import { lstat, readFile } from 'node:fs/promises'
import http from 'node:http'
import path from 'node:path'

/** The kinds of files Aivigo serves; others are refused when you submit. */
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
}
const here = (name) => readFile(new URL(name, import.meta.url))

/** The rules Aivigo puts on the page: no inline code or styles, and only the hosts in "csp". */
export function rules(manifest, hostPort) {
  const https = (list) => (Array.isArray(list) ? list : []).map((h) => ` https://${h}`).join('')
  return [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "font-src 'self'",
    `img-src 'self' data:${https(manifest.csp?.img)}`,
    `connect-src 'self'${https(manifest.csp?.connect)}`,
    "form-action 'self'",
    "base-uri 'none'",
    "object-src 'none'",
    "worker-src 'none'",
    `frame-ancestors http://localhost:${hostPort}`,
  ].join('; ')
}

/** A file of the page, or null: never outside the folder, hidden, or through a link. */
async function pageFile(dir, url) {
  let name
  try {
    name = decodeURIComponent(new URL(url, 'http://x').pathname).slice(1) || 'index.html'
  } catch {
    return null
  }
  if (!/^[A-Za-z0-9_][A-Za-z0-9._-]*(?:\/[A-Za-z0-9_][A-Za-z0-9._-]*)*$/.test(name)) return null
  const type = TYPES[path.extname(name).toLowerCase()]
  if (!type) return null
  let at = dir
  for (const part of name.split('/')) {
    at = path.join(at, part)
    const s = await lstat(at).catch(() => null)
    if (!s || s.isSymbolicLink()) return null
  }
  return readFile(at).then((body) => ({ body, type }), () => null)
}

const listen = (server, port) =>
  new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => resolve(server.address().port))
  })

/** Starts both addresses; `port` is the one to open, the page takes the next. 0 picks free ones. */
export async function startDev(dir, port = 4000) {
  const manifest = async () => JSON.parse(await readFile(path.join(dir, 'aivigo-app.json'), 'utf8'))
  await manifest().catch(() => {
    throw new Error(`No readable aivigo-app.json in ${dir}`)
  })
  let hostPort = 0
  let pagePort = 0
  const readers = new Set()

  // Another site could point its name at 127.0.0.1 to read these pages: only "localhost" is answered.
  const local = (req, at) => req.headers.host === `localhost:${at}` || req.headers.host === `127.0.0.1:${at}`
  const send = (res, status, type, body) =>
    res
      .writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
      .end(body)
  const guard = (at, run) => (req, res) => {
    if (!local(req, at()) || !['GET', 'HEAD'].includes(req.method)) return send(res, 403, 'text/plain', 'Refused')
    run(req, res).catch((err) => send(res, 500, 'text/plain; charset=utf-8', err.message))
  }

  const page = http.createServer(
    guard(
      () => pagePort,
      async (req, res) => {
        const shared = { '/_aivigo/bridge-v1.js': 'text/javascript', '/_aivigo/theme-v1.css': 'text/css' }[req.url]
        const file = shared
          ? { body: await here(path.basename(req.url)), type: `${shared}; charset=utf-8` }
          : await pageFile(dir, req.url)
        res.setHeader('content-security-policy', rules(await manifest(), hostPort))
        res.setHeader('referrer-policy', 'no-referrer')
        if (!file) return send(res, 404, 'text/plain; charset=utf-8', 'No such file in this utility')
        send(res, 200, file.type, file.body)
      },
    ),
  )
  const host = http.createServer(
    guard(
      () => hostPort,
      async (req, res) => {
        if (req.url === '/changes') {
          res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }).write(':\n\n')
          readers.add(res)
          res.on('close', () => readers.delete(res))
          return
        }
        if (req.url === '/manifest')
          return send(res, 200, TYPES['.json'], JSON.stringify({ manifest: await manifest(), pagePort }))
        const file = { '/': 'host.html', '/host.js': 'host.js', '/host.css': 'host.css' }[req.url]
        if (!file) return send(res, 404, 'text/plain', 'Not found')
        send(res, 200, TYPES[path.extname(file)], await here(file))
      },
    ),
  )
  hostPort = await listen(host, port)
  try {
    pagePort = await listen(page, port && port + 1)
  } catch (err) {
    host.close()
    throw err
  }

  let timer
  const tell = () => {
    clearTimeout(timer)
    timer = setTimeout(() => readers.forEach((r) => r.write('data: change\n\n')), 100)
  }
  let watcher
  try {
    watcher = watch(dir, { recursive: true }, tell)
  } catch {
    watcher = watch(dir, tell)
  }
  return {
    url: `http://localhost:${hostPort}`,
    pageUrl: `http://localhost:${pagePort}`,
    close() {
      clearTimeout(timer)
      watcher.close()
      for (const s of [host, page]) {
        s.close()
        s.closeAllConnections()
      }
    },
  }
}
