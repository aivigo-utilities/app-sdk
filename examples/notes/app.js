// Everything goes through window.aivigo: the page has no server and cannot reach other sites.
const TEXT = {
  vi: {
    label: 'Việc cần nhớ',
    save: 'Lưu',
    remove: 'Xoá',
    sum: 'Tóm tắt bằng AI',
    busy: 'Đang tóm tắt…',
    empty: 'Chưa có ghi chú nào. Viết ghi chú đầu tiên ở ô bên trên.',
    denied: 'Bạn chưa cho phép nên ghi chú không lưu được. Bấm Lưu để được hỏi lại.',
    limit: 'Hôm nay bạn đã dùng hết lượt AI của tiện ích này. Mai dùng tiếp nhé.',
    blocked: 'Nội dung này không tóm tắt được.',
    full: 'Hết chỗ lưu. Xoá bớt ghi chú cũ rồi thử lại.',
    failed: 'Chưa làm được. Thử lại sau ít phút.',
    prompt: 'Tóm tắt các ghi chú sau thành tối đa ba gạch đầu dòng, bằng tiếng Việt:',
  },
  en: {
    label: 'Something to remember',
    save: 'Save',
    remove: 'Delete',
    sum: 'Sum up with AI',
    busy: 'Summing up…',
    empty: 'No notes yet. Write the first one above.',
    denied: 'You have not allowed saving notes. Press Save to be asked again.',
    limit: 'You have used up this utility’s AI for today. Come back tomorrow.',
    blocked: 'This cannot be summed up.',
    full: 'No space left. Delete some old notes and try again.',
    failed: 'That did not work. Try again in a few minutes.',
    prompt: 'Sum up these notes in at most three bullet points, in English:',
  },
}
const WHY = {
  denied: 'denied',
  permission_required: 'denied',
  storage_full: 'full',
  value_too_large: 'full',
  token_limit_reached: 'limit',
  utility_daily_limit_reached: 'limit',
  content_blocked: 'blocked',
}
const $ = (id) => document.getElementById(id)
const { aivigo } = window
let t = TEXT.vi
let notes = []

const say = (err) => aivigo.toast(t[WHY[err.code] ?? 'failed'])

function draw() {
  $('label').textContent = t.label
  $('save').textContent = t.save
  $('sum').textContent = t.sum
  $('empty').textContent = t.empty
  $('empty').hidden = notes.length > 0
  $('sum').hidden = notes.length < 2
  $('list').replaceChildren(
    ...notes.map((note, i) => {
      const li = document.createElement('li')
      const text = document.createElement('span')
      text.textContent = note
      const remove = document.createElement('button')
      remove.textContent = t.remove
      remove.setAttribute('aria-label', `${t.remove}: ${note}`)
      remove.onclick = () => keep(notes.filter((_, j) => j !== i))
      li.append(text, remove)
      return li
    }),
  )
}

async function keep(next) {
  try {
    await aivigo.storage.set('notes', next)
    notes = next
    draw()
    return true
  } catch (err) {
    say(err)
    return false
  }
}

const follow = ({ theme, language }) => {
  document.documentElement.dataset.theme = theme
  document.documentElement.lang = language
  t = TEXT[language] ?? TEXT.vi
  document.title = language === 'en' ? 'Quick notes' : 'Ghi chú nhanh'
  draw()
}

$('add').onsubmit = async (event) => {
  event.preventDefault()
  const text = $('text').value.trim()
  if (!text) return
  $('save').disabled = true
  if (await keep([text, ...notes])) $('text').value = ''
  $('save').disabled = false
  $('text').focus()
}

$('sum').onclick = async () => {
  $('sum').disabled = true
  $('sum').textContent = t.busy
  try {
    const { text } = await aivigo.ai.complete({
      prompt: `${t.prompt}\n${notes.map((n) => `- ${n}`).join('\n')}`,
      max_tokens: 400,
    })
    $('summary').textContent = text
  } catch (err) {
    say(err)
  }
  $('sum').disabled = false
  $('sum').textContent = t.sum
}

follow(await aivigo.getContext())
aivigo.onContextChange(follow)
notes = (await aivigo.storage.get('notes').catch(() => null)) ?? []
draw()
