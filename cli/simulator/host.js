/** The frame around the page: answers the App Bridge the way Aivigo does, with sample AI and storage in this browser. */
const $ = (id) => document.getElementById(id)
const settings = $('settings')
const frame = $('frame')
const { manifest: first, pagePort } = await (await fetch('/manifest')).json()
let manifest = first
const PAGE = `http://localhost:${pagePort}`
const METHODS = ['getContext', 'toast', 'openChat', 'resize', 'getSessionToken', 'ai.complete', 'storage.get', 'storage.set', 'storage.remove']
const SCOPE = { 'ai.complete': 'ai.user_quota', 'storage.get': 'storage', 'storage.set': 'storage', 'storage.remove': 'storage', getSessionToken: 'session' }
const SCOPE_WORDS = {
  session: 'Nhận ra bạn qua một mã riêng (không tên, không email)',
  'profile.basic': 'Biết tên hiển thị của bạn',
  'notify.send': 'Gửi thông báo cho bạn trong Aivigo',
  'ai.user_quota': 'Dùng AI trong gói của bạn',
  storage: 'Lưu dữ liệu riêng của tiện ích, xoá khi gỡ',
}
const LIMIT = { keys: 100, value: 32 * 1024, all: 512 * 1024 }

const mine = (what) => `${manifest.id}:${what}`
const read = (what, or) => JSON.parse(localStorage.getItem(mine(what)) ?? 'null') ?? or
const keep = (what, value) => localStorage.setItem(mine(what), JSON.stringify(value))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const bytes = (text) => new TextEncoder().encode(text).length

class Refused extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

const context = () => ({
  theme: settings.theme.value,
  language: settings.language.value,
  view: settings.view.value,
  platform: 'web',
  capabilities: METHODS,
})

/** Printable text on one line, of a sensible length. */
function line(v, max, name) {
  const s = typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim() : ''
  if (!s || s.length > max) throw new Refused('invalid_arguments', `${name} must be 1 to ${max} characters`)
  return s
}

let toastTimer
function toast(text) {
  $('toast').textContent = text
  $('toast').hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => ($('toast').hidden = true), 4000)
}

// One question at a time; calls made meanwhile wait for the same answer.
let asking = null
function ask() {
  asking ??= new Promise((resolve) => {
    const dialog = $('ask')
    $('ask-title').textContent = `Cho phép "${manifest.name?.[settings.language.value] ?? manifest.id}"?`
    $('ask-list').replaceChildren(
      ...(manifest.scopes ?? []).map((s) => Object.assign(document.createElement('li'), { textContent: SCOPE_WORDS[s] ?? s })),
    )
    dialog.returnValue = ''
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'yes'), { once: true })
    dialog.showModal()
  }).finally(() => (asking = null))
  return asking
}

async function allowed(method) {
  const scope = SCOPE[method]
  if (!(manifest.scopes ?? []).includes(scope))
    throw new Refused('permission_required', `Add "${scope}" to "scopes" in aivigo-app.json`)
  const agreed = read('agreed', null)
  if (agreed && manifest.scopes.every((s) => agreed.includes(s))) return
  // Like Aivigo: after a "no", asked again only when the person is working in the page.
  if (read('denied', false) && document.activeElement !== frame) throw new Refused('denied', 'The person said no')
  if (!(await ask())) {
    keep('denied', true)
    throw new Refused('denied', 'The person said no')
  }
  keep('denied', false)
  keep('agreed', manifest.scopes)
}

function complete(p) {
  const messages = p.messages ?? (typeof p.prompt === 'string' ? [{ role: 'user', content: p.prompt }] : null)
  if (!Array.isArray(messages) || !messages.length || messages.length > 50)
    throw new Refused('invalid_arguments', 'give prompt, or 1 to 50 messages')
  for (const m of messages)
    if (!['system', 'user', 'assistant'].includes(m?.role) || typeof m.content !== 'string' || !m.content || m.content.length > 40_000)
      throw new Refused('invalid_arguments', 'each message needs a role and 1 to 40000 characters')
  if (p.model !== undefined && !['aivigo-fast', 'aivigo-smart'].includes(p.model))
    throw new Refused('invalid_arguments', 'model must be aivigo-fast or aivigo-smart')
  if (p.max_tokens !== undefined && !(Number.isInteger(p.max_tokens) && p.max_tokens >= 1 && p.max_tokens <= 4000))
    throw new Refused('invalid_arguments', 'max_tokens must be 1 to 4000')
  return {
    text: `[AI mẫu] Đây là câu trả lời giả lập, dùng để thử giao diện.\n- Câu hỏi dài ${messages.at(-1).content.length} ký tự.\n- Trong Aivigo, AI thật sẽ trả lời ở đây.`,
    charged_tokens: 0,
  }
}

function storage(method, p) {
  if (typeof p.key !== 'string' || !/^[A-Za-z0-9._:-]{1,100}$/.test(p.key)) throw new Refused('invalid_arguments', 'key must be 1 to 100 of a-z, 0-9 and _ . : -')
  const all = read('storage', {})
  if (method === 'storage.get') return { value: Object.hasOwn(all, p.key) ? all[p.key] : null }
  if (method === 'storage.remove') delete all[p.key]
  else {
    const text = JSON.stringify(p.value)
    if (text === undefined) throw new Refused('invalid_arguments', 'value must be JSON')
    if (bytes(text) > LIMIT.value) throw new Refused('value_too_large', 'At most 32 KB per key')
    all[p.key] = p.value
    if (Object.keys(all).length > LIMIT.keys || bytes(JSON.stringify(all)) > LIMIT.all) throw new Refused('storage_full', 'No space left')
  }
  keep('storage', all)
  return { ok: true }
}

async function answer(method, p) {
  if (method === 'getContext') return context()
  if (method === 'toast') return toast(line(p.text, 160, 'text')), null
  if (method === 'openChat') {
    const prompt = line(p.prompt, 500, 'prompt')
    if (document.activeElement !== frame) throw new Refused('not_allowed', 'openChat works only after the person clicks in the page')
    return toast(`Mở chat với: ${prompt}`), null
  }
  if (method === 'resize') {
    if (!Number.isFinite(p.height)) throw new Refused('invalid_arguments', 'height must be a number')
    if (settings.view.value === 'card') frame.style.height = `${Math.round(Math.min(480, Math.max(80, p.height)))}px`
    return null
  }
  if (!METHODS.includes(method)) throw new Refused('not_supported', 'Aivigo does not have this function')
  await allowed(method)
  if (method === 'getSessionToken') return { token: 'sample-token-of-the-simulator', expires_in: 300 }
  const wanted = settings.answer.value
  if (wanted === 'slow') await wait(5000)
  const forAi = ['token_limit_reached', 'utility_daily_limit_reached', 'content_blocked'].includes(wanted)
  if (wanted === 'unavailable' || (forAi && method === 'ai.complete') || (wanted === 'storage_full' && method === 'storage.set'))
    throw new Refused(wanted, 'Chosen in the simulator')
  if (method !== 'ai.complete') return storage(method, p)
  const result = complete(p)
  await wait(600)
  return result
}

function log(text, bad) {
  $('log').prepend(Object.assign(document.createElement('li'), { textContent: text.slice(0, 500), className: bad ? 'bad' : '' }))
  while ($('log').children.length > 100) $('log').lastChild.remove()
}

window.addEventListener('message', async (event) => {
  if (event.source !== frame.contentWindow || event.origin !== PAGE || event.data?.aivigo !== 1) return
  const { id, method, params } = event.data
  const call = `${method} ${JSON.stringify(params ?? {})}`
  let reply
  try {
    reply = { result: await answer(method, params ?? {}) }
    log(call)
  } catch (err) {
    reply = { error: { code: err.code ?? 'unavailable', message: err.message } }
    log(`${call} → ${reply.error.code}: ${err.message}`, true)
  }
  frame.contentWindow.postMessage({ aivigo: 1, id, ...reply }, PAGE)
})

function show() {
  frame.className = `${settings.width.value} ${settings.theme.value}`
  if (settings.view.value === 'page') frame.style.height = ''
  $('name').textContent = manifest.name?.[settings.language.value] ?? manifest.id
}
settings.addEventListener('change', (event) => {
  if (event.target.name === 'view' && settings.view.value === 'card') frame.style.height = '200px'
  show()
  if (event.target.name !== 'answer' && event.target.name !== 'width')
    frame.contentWindow.postMessage({ aivigo: 1, event: 'context', context: context() }, PAGE)
})
$('reset').addEventListener('click', () => {
  for (const what of ['agreed', 'denied', 'storage']) localStorage.removeItem(mine(what))
  frame.src = `${PAGE}/`
})
new EventSource('/changes').onmessage = async () => {
  try {
    manifest = (await (await fetch('/manifest')).json()).manifest
  } catch {
    log('aivigo-app.json không đọc được', true)
    return
  }
  show()
  frame.src = `${PAGE}/`
}
show()
frame.src = `${PAGE}/`
