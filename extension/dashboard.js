const $ = (id) => document.getElementById(id)
function add(parent, tag, value = '', className = '') {
  const el = document.createElement(tag)
  el.className = className
  el.textContent = value
  parent.append(el)
  return el
}
const fmt = (n) => n.toLocaleString('zh-CN')
function renderSync(container, snapshot, codex, start, end, state) {
  const box = container.querySelector('[data-values]')
  const source = container.querySelector('select')
  const status = container.querySelector('small')
  container.hidden = false
  const draw = () => {
    box.replaceChildren()
    const pick = source.value
    const sum = (rows, key) =>
      Object.entries(rows || {}).reduce(
        (n, [date, r]) => n + (date >= start && date <= end ? r[key] || 0 : 0),
        0,
      )
    const web = snapshot?.web?.[pick === '全部' ? 'ChatGPT' : pick]
    const count = (n) => n.toLocaleString('zh-CN')
    const line = (label, text) => {
      const row = document.createElement('div')
      row.style.cssText =
        'display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:6px 0'
      const strong = document.createElement('strong')
      strong.textContent = text
      row.append(label, strong)
      box.append(row)
    }
    const local = sum(codex.days, 'total'),
      input = sum(web, 'input'),
      output = sum(web, 'output')
    if (pick === '全部' || pick === 'Codex') {
      line('Codex · 日志 Token', count(local))
      const q = codex.quota
      for (const w of [q?.primary, q?.secondary]) {
        if (!w) continue
        const label = { 300: '5 小时', 10080: '每周' }[w.window_minutes] || w.window_minutes + ' 分钟'
        line(
          'Codex · ' + label + '剩余',
          w.resets_at * 1000 > Date.now() ? Math.max(0, 100 - w.used_percent) + '%' : '快照已过期',
        )
      }
      if (!q?.primary && !q?.secondary) line('Codex 额度', '暂无快照')
    }
    if (pick !== 'Codex') {
      if (web) {
        line((pick === '全部' ? 'ChatGPT' : pick) + ' · 估算 Token', count(input + output))
        line('网页输入 / 输出估算', count(input) + ' / ' + count(output))
        line('发送 / 回复', count(sum(web, 'sent')) + ' / ' + count(sum(web, 'replies')))
        if (pick === '全部') line('合计估算 · 含日志用量', count(local + input + output))
      } else line(pick, '暂无同步记录')
    }
    status.textContent = [
      state,
      ...(snapshot?.devices || []).map(
        (d) =>
          d.name +
          ' ' +
          (Date.now() - d.at < 150000 ? '最近在线' : '上次同步') +
          ' ' +
          new Date(d.at).toLocaleString(),
      ),
      codex.quota?.time ? '额度快照 ' + new Date(codex.quota.time).toLocaleString() : '',
    ]
      .filter(Boolean)
      .join(' · ')
  }
  source.onchange = draw
  draw()
}
function chooseAccount(keys, accounts = []) {
  const picker = $('accountFilter'),
    old = picker.value
  const ids = [...new Set(['unknown', ...keys, ...accounts.map((a) => a.id)])]
  picker.replaceChildren(
    ...ids.map(
      (id) =>
        new Option(
          id === 'unknown'
            ? '未归属 · 本地'
            : id.startsWith('unknown-')
              ? '未归属 · ' + id.slice(8, 21)
              : '账号 ' + id,
          id,
        ),
    ),
  )
  picker.value = ids.includes(old) ? old : 'unknown'
  const panel = $('accountQuota')
  panel.replaceChildren()
  panel.hidden = !accounts.length
  for (const a of accounts) {
    const row = document.createElement('p')
    const fmt = (t) => (t ? new Date(t).toLocaleString() : '未知')
    const parts = a.periods.map((p) => {
      const past = p.reset * 1000 <= Date.now()
      return (
        (p.minutes === 300 ? '5 小时' : '每周') +
        ' ' +
        (past ? '已过期' : p.left == null ? '未知' : p.left + '% 剩余') +
        (p.reset ? ' · 恢复 ' + fmt(p.reset * 1000) : '')
      )
    })
    const status =
      a.status === '有效'
        ? a.periods.every((p) => !p.reset || p.reset * 1000 <= Date.now())
          ? '已过期'
          : Date.now() - a.time > 300000
            ? '无法核实'
            : a.status
        : a.status
    row.textContent = [
      '账号 ' + a.id,
      a.plan || '套餐未知',
      status,
      ...parts,
      'Codex CLI 快照 ' + fmt(a.time),
      '核对 ' + fmt(a.checked),
    ].join(' ｜ ')
    panel.append(row)
  }
  if (accounts.length)
    panel.append(
      '手动更新：npm run accounts -- refresh 。未登录时，请在对应独立配置中自行完成 codex login。',
    )
  return picker.value
}
$('accountFilter').onchange = () => refresh()
function render(data) {
  if (!data.snapshot?.byAccount) delete data.snapshot
  const snapshot = data.snapshot
  const owner = chooseAccount(
    [
      ...Object.keys(snapshot?.byAccount || {}),
      ...Object.keys(data)
        .filter((k) => k.startsWith('owner:'))
        .map((k) => data[k]),
    ],
    snapshot?.codex?.accounts,
  )
  const localOwner = owner.endsWith('-' + data.profile) ? 'unknown' : owner
  for (const [k, r] of Object.entries(data)) {
    if (k.startsWith('msg:') && (data['owner:' + r.chat] || 'unknown') !== localOwner) delete data[k]
    if (k.startsWith('active:') && localOwner !== 'unknown') delete data[k]
    if (k.startsWith('duration:')) {
      const [, chat, date] = k.split(':')
      if ((data['owner:' + chat] || 'unknown') === localOwner)
        data['active:' + date] = (data['active:' + date] || 0) + r
    }
  }
  if (snapshot) {
    const codex = snapshot.codex
    data.snapshot = {
      ...snapshot,
      web: snapshot.byAccount?.[owner] || {},
      codex: codex.partitions?.[owner] || (owner === 'unknown' ? codex : { days: {} }),
    }
  }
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
  const syncStatus = data.syncOff ? '已暂停同步' : data.syncState || '未连接'
  $('state').textContent += ' · ' + syncStatus
  $('linked').hidden = !data.snapshot
  if (data.snapshot)
    renderSync(
      $('linked'),
      data.snapshot,
      data.snapshot.codex,
      span ? date(1 - span) : '',
      date(0),
      syncStatus + ' · ' + new Date(data.synced).toLocaleString(),
    )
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
chrome.runtime.sendMessage({ type: 'sync' }).catch(() => {})
$('manage').onclick = () => chrome.runtime.sendMessage({ type: 'manage' })
refresh().then(() => {
  $('scroll').scrollLeft = $('scroll').scrollWidth
})
