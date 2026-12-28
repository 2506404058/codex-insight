const $ = (id) => document.getElementById(id)
function add(parent, tag, value = '', className = '') {
  const el = document.createElement(tag)
  el.className = className
  el.textContent = value
  parent.append(el)
  return el
}
const fmt = (n) => n.toLocaleString('zh-CN')
function render(data) {
  const { shift, day, summarize } = Insight,
    today = new Date(),
    days = summarize(data)
  const date = (n) => day(shift(today, n))
  const span = Number($('range').value),
    models = new Map(),
    chats = new Set()
  let sent = 0,
    replies = 0,
    input = 0,
    output = 0,
    active = 0,
    estimated = 0
  for (const [key, d] of days) {
    if (span && key < date(1 - span)) continue
    sent += d.sent
    replies += d.replies
    input += d.input
    output += d.output
    active += d.active
    estimated += d.estimated
    d.chats.forEach((id) => chats.add(id))
    d.models.forEach((v, m) => models.set(m, (models.get(m) || 0) + v))
  }
  $('state').textContent = 'ChatGPT · ' + (data.paused ? '已暂停' : '本机统计')
  for (const id of ['cards', 'models', 'heat', 'trend']) $(id).replaceChildren()
  for (const [title, value, hint] of [
    ['文本 Token 估算', fmt(input + output), '输入 ' + fmt(input) + ' · 输出 ' + fmt(output)],
    ['消息总数', fmt(sent + replies), '发送 ' + fmt(sent) + ' · 回复 ' + fmt(replies)],
    ['对话数', fmt(chats.size), '按会话 ID 去重'],
    [
      '活跃时长估算',
      Math.floor(active / 3600) + ' 时 ' + Math.floor((active % 3600) / 60) + ' 分',
      '仅计前台交互时段',
    ],
  ]) {
    const card = add($('cards'), 'div')
    add(card, 'small', title)
    add(card, 'strong', value)
    add(card, 'small', hint)
  }
  const week = Array.from({ length: 7 }, (_, i) => date(i - 6))
  const total = (k) => (days.get(k)?.sent || 0) + (days.get(k)?.replies || 0)
  const max = Math.max(1, ...week.map(total))
  for (const key of week) {
    const bar = add($('trend'), 'div'),
      d = days.get(key)
    bar.title = key + ' · 发送 ' + (d?.sent || 0) + ' · 回复 ' + (d?.replies || 0)
    add(bar, 'b', total(key))
    add(bar, 'i', '', 'mint').style.height = ((d?.replies || 0) * 132) / max + 'px'
    add(bar, 'i').style.height = ((d?.sent || 0) * 132) / max + 'px'
    add(bar, 'small', key.slice(5).replace('-', '/'))
  }
  for (const [name, n] of [...models].sort((a, b) => b[1] - a[1])) {
    const line = add($('models'), 'div', '', 'line')
    add(line, 'span', name)
    add(line, 'small', n + ' 条 · ' + Math.round((n / replies) * 100) + '%')
    add(add($('models'), 'div', '', 'track'), 'div').style.width = (n / replies) * 100 + '%'
  }
  if (!replies)
    add(
      $('models'),
      'p',
      data.paused ? '记录已暂停。' : '打开 ChatGPT 对话，或从「数据管理」导入历史记录。',
    )
  const tile = (parent, level) => {
    const el = add(parent, 'i')
    el.style.background = level
      ? 'color-mix(in srgb,var(--purple) ' + level * 25 + '%,var(--bg))'
      : 'var(--border)'
    return el
  }
  let count = 0
  for (let i = 0; i < shift(today, -364).getDay(); i++) add($('heat'), 'span')
  for (let i = -364; i <= 0; i++) {
    const key = date(i),
      n = total(key)
    if (n) count++
    tile($('heat'), n > 50 ? 4 : n > 20 ? 3 : n > 5 ? 2 : n ? 1 : 0).title = key + ' · ' + n + ' 条'
  }
  $('days').textContent = count + ' 天有消息'
  $('legend').textContent = '少　'
  for (let n = 0; n <= 4; n++) tile($('legend'), n)
  $('legend').append('　多')
  $('note').textContent =
    '仅统计已加载或已导入的消息。选定范围内有 ' +
    fmt(estimated) +
    ' 条缺少时间戳，按首次看到的日期统计。Token 根据可见文本粗估，不含隐藏上下文、附件和推理，不代表官方用量或剩余额度。'
}
let timer
async function refresh() {
  render(await chrome.storage.local.get(null))
}
chrome.storage.onChanged.addListener(() => {
  clearTimeout(timer)
  timer = setTimeout(refresh, 180)
})
$('range').onchange = refresh
$('manage').onclick = () => chrome.runtime.sendMessage({ type: 'manage' })
refresh().then(() => {
  $('scroll').scrollLeft = $('scroll').scrollWidth
})
