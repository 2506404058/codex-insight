const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os')
const defaultHome = process.env.CODEX_HOME || path.join(os.homedir(), '.codex'),
  cache = new Map()
const day = (d) => new Date(d).toLocaleDateString('sv-SE')
function read(file) {
  const { mtimeMs, size } = fs.statSync(file),
    key = mtimeMs + ':' + size
  if (cache.get(file)?.key === key) return cache.get(file)
  const activity = {}
  let project = '未标注'
  const bump = (map, k) => {
    map[k] = (map[k] || 0) + 1
  }
  let model = '未标注',
    prev = 0,
    limits = Object.create(null),
    rows = {},
    id = file
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (
      !line.includes('"item_completed"') &&
      !line.includes('"task_complete"') &&
      !line.includes('"token_count"') &&
      !line.includes('"turn_context"') &&
      !line.includes('"session_meta"')
    )
      continue
    let e
    try {
      e = JSON.parse(line)
    } catch {
      continue
    }
    const p = e?.payload
    if (!p || !Number.isFinite(Date.parse(e.timestamp))) continue
    if (e.type === 'session_meta') {
      id = p.id || id
      project = path.win32.basename(p.cwd || '') || '未标注'
      continue
    }
    if (e.type === 'turn_context') {
      model = p.model || model
      continue
    }
    if (e.type !== 'event_msg') continue
    const dateKey = day(e.timestamp)
    const a = (activity[dateKey] ??= {
      turns: 0,
      ms: 0,
      tools: Object.create(null),
      commands: Object.create(null),
      skills: Object.create(null),
      times: { 思考: 0, 回复: 0, 工具: 0 },
      calls: 0,
      reasoning: 0,
    })
    if (p.type === 'task_complete') {
      a.turns++
      a.ms += p.duration_ms || 0
      continue
    }
    if (p.type === 'item_completed') {
      const it = p.item || {},
        kind = it.type
      const ms = Math.max(0, (p.completed_at_ms || 0) - (p.started_at_ms || p.completed_at_ms || 0))
      if (kind === 'Reasoning') a.times.思考 += ms
      if (kind === 'AgentMessage') a.times.回复 += ms
      const tool = {
        CommandExecution: '终端命令',
        McpToolCall: it.tool,
        ImageView: '查看图片',
        FileChange: '编辑文件',
        WebSearch: '网页搜索',
      }[kind]
      if (tool) {
        bump(a.tools, tool)
        a.times.工具 += ms
      }
      if (kind === 'CommandExecution') {
        const cmd = Array.isArray(it.command) ? it.command.join(' ') : String(it.command || '')
        const exe = Array.isArray(it.command)
          ? it.command[0]
          : cmd.match(/^"?(.+?\.exe)\b/i)?.[1] || cmd.split(/\s/)[0]
        const prog = path.win32.basename(String(exe || '')).replace(/\.exe$/i, '')
        bump(a.commands, /^[\w.-]+$/.test(prog) ? prog : '其他')
        if (/Get-Content|\bcat\b|\btype\b/i.test(cmd))
          for (const m of cmd.matchAll(/skills[\\/]([a-z0-9_.-]+)[\\/]SKILL\.md/gi)) bump(a.skills, m[1])
      }
      continue
    }
    if (p.type !== 'token_count') continue
    const r = p.rate_limits
    if (r?.primary || r?.secondary) {
      const window = (x) =>
        x && Number.isFinite(x.used_percent)
          ? {
              used_percent: x.used_percent,
              window_minutes: x.window_minutes,
              resets_at: x.resets_at,
            }
          : null
      limits[r.limit_id || 'codex'] = {
        time: e.timestamp,
        primary: window(r.primary),
        secondary: window(r.secondary),
      }
    }
    const total = p.info?.total_token_usage?.total_tokens,
      u = p.info?.last_token_usage
    if (!u || !total || total === prev) continue
    prev = total
    a.calls++
    a.reasoning += u.reasoning_output_tokens || 0
    const date = dateKey,
      name = p.info.model || model,
      k = JSON.stringify([date, name])
    const row = (rows[k] ??= { date, name, input: 0, cached: 0, output: 0, total: 0 })
    for (const a of ['input', 'output', 'total']) row[a] += u[a + '_tokens'] || 0
    row.cached += u.cached_input_tokens || 0
  }
  const data = { key, id, project, activity, limits, rows: Object.values(rows) }
  cache.set(file, data)
  return data
}
function report(root = defaultHome) {
  let sessions = new Map(),
    skipped = 0
  const present = new Set()
  for (const folder of ['sessions', 'archived_sessions']) {
    const dir = path.join(root, folder)
    let files
    try {
      files = fs.readdirSync(dir, { recursive: true })
    } catch (error) {
      if (error.code !== 'ENOENT') skipped++
      continue
    }
    for (const rel of files) {
      if (!rel.endsWith('.jsonl')) continue
      const candidate = path.join(dir, rel)
      try {
        if (!fs.lstatSync(candidate).isFile()) continue
        present.add(candidate)
        const data = read(candidate)
        sessions.set(data.id, data)
      } catch {
        skipped++
      }
    }
  }
  for (const f of cache.keys()) if (!present.has(f)) cache.delete(f)
  const config = readAccounts(root)
  if (!config.entries.length) return aggregate(sessions, skipped)
  const groups = new Map([['unknown', new Map()]])
  for (const a of config.entries) groups.set(a.id, new Map())
  for (const [id, s] of sessions) {
    const owner = config.bindings[id]
    ;(groups.get(owner) || groups.get('unknown')).set(id, s)
  }
  const partitions = {}
  for (const [owner, group] of groups) {
    const d = aggregate(group, skipped)
    d.limits = {}
    const entry = config.entries.find((a) => a.id === owner)
    if (entry && publicAccount(entry).status === '有效')
      d.limits.codex = { ...entry.windows, time: new Date(entry.time).toISOString(), live: true }
    partitions[owner] = d
  }
  const accounts = config.entries.map((a) => publicAccount(a))
  return { ...partitions.unknown, accounts, partitions }
}
// Pure aggregation is shared with the demo. The demo never scans the filesystem.
function aggregate(sessions, skipped = 0) {
  let limits = Object.create(null),
    rows = [],
    activity = []
  let sessionNumber = 0
  for (const s of sessions.values()) {
    sessionNumber++
    rows.push(...s.rows)
    const byDate = new Map()
    for (const r of s.rows) {
      const v = byDate.get(r.date) || { total: 0, input: 0, cached: 0, output: 0 }
      for (const k of Object.keys(v)) v[k] += r[k]
      byDate.set(r.date, v)
    }
    for (const [date, a] of Object.entries(s.activity)) {
      if (!a.calls && !a.turns && !Object.keys(a.tools).length) continue
      activity.push({ date, session: sessionNumber, project: s.project, ...a, ...byDate.get(date) })
    }
    for (const [k, v] of Object.entries(s.limits))
      if (!limits[k] || v.time > limits[k].time) limits[k] = v
  }
  const days = Array.from({ length: 7 }, (_, i) => {
    let d = new Date()
    d.setDate(d.getDate() + i - 6)
    return day(d)
  })
  const today = days[6],
    trend = days.map((d) => rows.filter((r) => r.date === d).reduce((s, r) => s + r.total, 0))
  const groups = [today, days[0], today.slice(0, 7), ''].map((start) => {
    let m = new Map()
    for (let r of rows)
      if (r.date >= start && r.date <= today) {
        if (!m.has(r.name)) m.set(r.name, { name: r.name, input: 0, output: 0, cached: 0, total: 0 })
        for (const k of ['input', 'output', 'cached', 'total']) m.get(r.name)[k] += r[k]
      }
    return [...m.values()].sort((a, b) => b.total - a.total)
  })
  const rate = (input, cached) => (input > 0 ? Number(((100 * cached) / input).toFixed(2)) : null)
  const cacheSummary = groups.map((list, i) => {
    let input = 0,
      cached = 0
    for (const row of list) {
      input += row.input
      cached += row.cached
      row.cacheHitPercent = rate(row.input, row.cached)
    }
    return {
      period: ['今日', '近七日', '本月', '全部'][i],
      input,
      cached,
      cacheHitPercent: rate(input, cached),
    }
  })
  const cacheTrend = [null, ...groups[1].map((r) => r.name)].map((model) => {
    const points = days.map((date) => {
      let input = 0,
        cached = 0,
        total = 0
      for (const r of rows)
        if (r.date === date && (model === null || r.name === model)) {
          input += r.input
          cached += r.cached
          total += r.total
        }
      return { date, input, cached, total, cacheHitPercent: rate(input, cached) }
    })
    return { model, points }
  })
  return {
    activity,
    limits,
    days,
    trend,
    groups,
    cacheSummary,
    cacheTrend,
    skipped,
    sessions: sessions.size,
    updated: new Date().toISOString(),
  }
}
// Only ask the signed-in CLI for the current windows. Never open auth.json.
function accountWindows(home = defaultHome, verify, spawn = require('node:child_process').spawn) {
  return new Promise((resolve, reject) => {
    const child = spawn('codex', ['app-server'], {
      cwd: os.homedir(),
      env: { ...process.env, CODEX_HOME: home },
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
    })
    let done = false,
      identity,
      windows
    const timer = setTimeout(() => finish(), 20000)
    function finish(value) {
      if (done) return
      done = true
      clearTimeout(timer)
      child.stdin.end()
      if (value) resolve(value)
      else {
        child.kill()
        reject(Error('Quota unavailable'))
      }
    }
    child.on('error', () => finish())
    child.on('exit', () => finish())
    child.stdin.on('error', () => finish())
    const send = (method, id, params) => child.stdin.write(JSON.stringify({ method, id, params }) + '\n')
    require('node:readline')
      .createInterface({ input: child.stdout })
      .on('line', (line) => {
        if (done) return
        let msg
        try {
          msg = JSON.parse(line)
        } catch {
          return
        }
        if (msg.id === 1) {
          if (msg.error) return finish()
          send('initialized')
          if (verify) send('account/read', 3, { refreshToken: false })
          else send('account/rateLimits/read', 2)
        } else if (msg.method === 'account/updated' && identity) {
          return finish({ status: '无法核实' })
        } else if (msg.id === 3 || msg.id === 4) {
          const a = msg.result?.account
          if (!a)
            return finish({ status: !msg.error && msg.result?.account === null ? '未登录' : '无法核实' })
          if (a.type !== 'chatgpt' || typeof a.email !== 'string' || !a.email.trim())
            return finish({ status: '无法核实' })
          if (!verify || (msg.id === 4 && !identity)) return finish()
          const pin = verify(a.email)
          if (msg.id === 4)
            return finish(
              pin === identity.pin && a.planType === identity.plan
                ? { ...identity, windows, status: '有效' }
                : { status: '无法核实' },
            )
          identity = { pin, plan: a.planType }
          send('account/rateLimits/read', 2)
        } else if (msg.id === 2) {
          const q = msg.result?.rateLimitsByLimitId?.codex ?? msg.result?.rateLimits
          if (
            !q ||
            (q.limitId && q.limitId !== 'codex') ||
            (verify && q.planType && identity?.plan && q.planType !== identity.plan)
          )
            return finish()
          const convert = (w) =>
            Number.isFinite(w?.usedPercent) && Number.isFinite(w?.resetsAt) && w.windowDurationMins > 0
              ? {
                  used_percent: Math.min(100, Math.max(0, w.usedPercent)),
                  window_minutes: w.windowDurationMins,
                  resets_at: w.resetsAt,
                }
              : null
          const primary = convert(q.primary),
            secondary = convert(q.secondary)
          windows = primary || secondary ? { primary, secondary } : null
          if (verify && windows) send('account/read', 4, { refreshToken: false })
          else finish(windows)
        }
      })
    send('initialize', 1, { clientInfo: { name: 'codex-insight', version: '3.2.2' } })
  })
}

// Start one non-blocking lookup and let all visible panels share the result.
function makeQuotaRefresh(read = accountWindows, now = Date.now) {
  let cached,
    pending,
    failed = false,
    last = -Infinity
  return (d, manual = false) => {
    const current = now(),
      log = d.limits.codex
    if (cached && (!log || Date.parse(cached.time) > Date.parse(log.time))) d.limits.codex = cached
    if (failed && log && Date.parse(log.time) > last) failed = false
    const q = d.limits.codex
    const stale =
      !q ||
      (!q.primary && !q.secondary) ||
      [q.primary, q.secondary].some((w) => w && !(w.resets_at * 1000 > current))
    if (!pending && (manual || stale) && current - last >= (manual ? 3000 : 60000)) {
      last = current
      failed = false
      pending = Promise.resolve()
        .then(read)
        .then((value) => {
          cached = { ...value, time: new Date(now()).toISOString(), live: true }
        })
        .catch(() => {
          failed = true
        })
        .finally(() => {
          pending = null
        })
    }
    d.quotaStatus = pending ? 'loading' : failed ? 'failed' : stale ? 'expired' : 'ok'
    return d
  }
}
const refreshQuota = makeQuotaRefresh()
// Kept here so older two-file launchers can load the complete runtime.
const syncRoot = path.join(defaultHome, 'codex-insight-sync')
const syncPort = 47391
const crypto = require('node:crypto')
const accountId = (x) => typeof x === 'string' && /^[a-f0-9]{16}$/.test(x)
function readAccounts(root) {
  const f = path.join(root, 'insight-accounts.json')
  if (!fs.existsSync(f)) return { entries: [], bindings: {} }
  const config = JSON.parse(fs.readFileSync(f, 'utf8'))
  if (
    !config.entries.every((a) => accountId(a.id)) ||
    new Set(config.entries.map((a) => a.id)).size !== config.entries.length
  )
    throw Error('Invalid account configuration')
  return config
}
function publicAccount(a, now = Date.now()) {
  const { id, plan, checked, time, status, windows } = a
  const periods = [300, 10080].map((minutes) => {
    const w = [windows?.primary, windows?.secondary].find((w) => w?.window_minutes === minutes)
    if (!w) return { minutes, status: '未知' }
    const expired = w.resets_at * 1000 <= now
    return {
      minutes,
      reset: w.resets_at,
      status: expired ? '已过期' : '快照',
      left: expired ? null : 100 - w.used_percent,
    }
  })
  const current =
    status === '有效'
      ? periods.some((p) => p.status === '快照')
        ? now - time > 300000
          ? '无法核实'
          : '有效'
        : periods.some((p) => p.status === '已过期')
          ? '已过期'
          : '未知'
      : status || '未知'
  return { id, plan, checked, time, status: current, periods }
}
function acceptSnapshot(old, result, now = Date.now()) {
  const next = { ...old, checked: now, status: result.status }
  if (result.status !== '有效' || !result.pin || !result.windows || old.pin !== result.pin)
    return { ...next, status: result.status === '未登录' ? '未登录' : '无法核实' }
  return { ...next, time: now, windows: result.windows, plan: result.plan }
}
let checkingAccounts, accountRefreshFailed = false
async function checkAccounts(root, only, read = accountWindows) {
  const target = path.join(root, 'insight-accounts.json')
  const before = fs.readFileSync(target, 'utf8')
  const config = JSON.parse(before)
  for (const a of config.entries) {
    if (only && a.id !== only) continue
    let result = { status: '无法核实' }
    if (!a.home || !a.pin) continue
    if (fs.existsSync(a.home)) {
      try {
        result = await read(a.home, (email) =>
          crypto.createHmac('sha256', config.salt).update(email).digest('hex'),
        )
      } catch {}
    }
    Object.assign(a, acceptSnapshot(a, result))
  }
  saveAccounts(root, config, before)
}
function saveAccounts(root, config, before) {
  const target = path.join(root, 'insight-accounts.json')
  const lock = target + '.lock'
  const fd = fs.openSync(lock, 'wx', 0o600)
  try {
    if ((fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null) !== before)
      throw Error('账号设置已变化，请重试')
    const tmp = target + '.' + crypto.randomUUID()
    fs.writeFileSync(tmp, JSON.stringify(config), { mode: 0o600, flag: 'wx' })
    fs.renameSync(tmp, target)
  } finally {
    fs.closeSync(fd)
    fs.unlinkSync(lock)
  }
}
function compactCodex(d) {
  const days = {}
  for (const a of d.activity) {
    const r = (days[a.date] ??= { input: 0, output: 0, total: 0, cached: 0 })
    for (const k of Object.keys(r)) r[k] += a[k] || 0
  }
  return {
    days,
    quota: d.limits.codex,
    updated: d.updated,
    accounts: d.accounts,
    partitions:
      d.partitions &&
      Object.fromEntries(Object.entries(d.partitions).map(([id, r]) => [id, compactCodex(r)])),
  }
}
function validateRows(rows) {
  if (!Array.isArray(rows) || rows.length > 100000) throw Error('Invalid snapshot')
  return rows.map(({ id, day, role, tokens, dated, source, owner }) => {
    if (
      !/^[\w-]{1,128}$/.test(id) ||
      typeof id !== 'string' ||
      typeof day !== 'string' ||
      !/^\d{4}-\d\d-\d\d$/.test(day) ||
      !['user', 'assistant'].includes(role) ||
      !Number.isSafeInteger(tokens) ||
      tokens < 0 ||
      tokens > 100000000
    )
      throw Error('Invalid message')
    if (owner != null && !accountId(owner)) throw Error('Invalid owner')
    return {
      owner,
      id,
      day,
      role,
      tokens,
      dated: dated === true,
      source: source === 'import' ? 'import' : 'live',
    }
  })
}
function summarizeWeb(profiles) {
  const owners = new Map([['unknown', []]])
  for (const p of profiles) {
    const groups = new Map()
    for (const r of JSON.parse(p.body)) {
      const id = r.owner || 'unknown-' + p.browser + '-' + p.id
      if (!groups.has(id)) groups.set(id, [])
      groups.get(id).push(r)
    }
    for (const [id, rows] of groups) {
      if (!owners.has(id)) owners.set(id, [])
      owners.get(id).push({ ...p, body: JSON.stringify(rows) })
    }
  }
  const byAccount = Object.fromEntries([...owners].map(([id, ps]) => [id, webGroup(ps).web]))
  return {
    devices: profiles.map((p) => ({ name: p.browser, at: p.seen })),
    web: byAccount.unknown,
    byAccount,
  }
}
function webGroup(profiles) {
  const devices = [],
    merged = new Map()
  const group = (name) => {
    if (!merged.has(name)) merged.set(name, new Map())
    return merged.get(name)
  }
  group('ChatGPT')
  for (const p of profiles) {
    devices.push({ name: p.browser, at: p.seen })
    for (const row of JSON.parse(p.body)) {
      for (const list of [group('ChatGPT'), group(p.browser)]) {
        const scoped = row.owner ? row.id : p.id + ':' + row.id
        const old = list.get(scoped)
        const priority = (r) => Number(r.dated) + 2 * Number(r.source === 'import')
        if (!old || priority(row) > priority(old)) list.set(scoped, row)
        else if (priority(row) === priority(old))
          list.set(scoped, {
            ...old,
            day: old.day < row.day ? old.day : row.day,
            tokens: Math.max(old.tokens, row.tokens),
          })
      }
    }
  }
  const web = {}
  for (const [name, list] of merged) {
    const days = (web[name] = {})
    for (const row of list.values()) {
      const d = (days[row.day] ??= { sent: 0, replies: 0, input: 0, output: 0, undated: 0 })
      d[row.role === 'user' ? 'sent' : 'replies']++
      d[row.role === 'user' ? 'input' : 'output'] += row.tokens
      if (!row.dated) d.undated++
    }
  }
  return { devices, web }
}
function openStore(root) {
  const { DatabaseSync } = require('node:sqlite')
  const db = new DatabaseSync(path.join(root, 'accounts-v2.sqlite'))
  db.exec(
    'PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS profiles(id TEXT PRIMARY KEY,browser TEXT,seen INTEGER,revision TEXT,body TEXT); CREATE TABLE IF NOT EXISTS desktop(id INTEGER PRIMARY KEY,body TEXT)',
  )
  // Copy legacy snapshots once. A fresh v2 revision forces the first browser upload.
  const legacyPath = path.join(root, 'usage.sqlite')
  if (fs.existsSync(legacyPath) && !db.prepare('PRAGMA user_version').get().user_version) {
    let old
    try {
      old = new DatabaseSync(legacyPath, { readOnly: true })
      db.exec('BEGIN IMMEDIATE')
      const copy = db.prepare('INSERT OR IGNORE INTO profiles VALUES(?,?,?,?,?)')
      for (const p of old.prepare('SELECT id,browser,seen,body FROM profiles').all()) {
        const rows = validateRows(JSON.parse(p.body).map((r) => ({ ...r, owner: undefined })))
        copy.run(p.id, p.browser, p.seen, 'legacy', JSON.stringify(rows))
      }
      db.exec('PRAGMA user_version=1; COMMIT')
    } catch {
      try {
        db.exec('ROLLBACK')
      } catch {}
      // Leave the original database untouched. Connected profiles can resubmit their own records.
    } finally {
      old?.close()
    }
  }
  const read = () =>
    summarizeWeb(db.prepare('SELECT id,browser,seen,body FROM profiles ORDER BY id').all())
  const save = (d) =>
    db.prepare('INSERT OR REPLACE INTO desktop VALUES(1,?)').run(JSON.stringify(compactCodex(d)))
  function exchange({ id, browser, revision, rows }, getReport) {
    if (
      ![id, revision].every((x) => typeof x === 'string' && /^[a-f0-9-]{36}$/.test(x)) ||
      !['Chrome', 'Edge'].includes(browser)
    )
      throw Error('Invalid device')
    if (rows !== undefined) {
      const body = JSON.stringify(validateRows(rows))
      db.prepare('INSERT OR REPLACE INTO profiles VALUES(?,?,?,?,?)').run(
        id,
        browser,
        Date.now(),
        revision,
        body,
      )
    } else if (
      !db.prepare('UPDATE profiles SET seen=? WHERE id=? AND revision=?').run(Date.now(), id, revision)
        .changes
    )
      return { resend: true }
    let codex = JSON.parse(db.prepare('SELECT body FROM desktop WHERE id=1').get()?.body || 'null')
    if (!codex || Date.now() - Date.parse(codex.updated) > 60000) {
      const d = getReport()
      if (
        !d.accounts &&
        codex?.quota &&
        (!d.limits.codex || Date.parse(codex.quota.time) > Date.parse(d.limits.codex.time))
      )
        d.limits.codex = codex.quota
      save(d)
      codex = compactCodex(d)
    }
    return { ...read(), codex }
  }
  return { read, exchange, save, close: () => db.close() }
}
function makeBridge(root, getReport = report) {
  const key = fs.readFileSync(path.join(root, 'pair.key'))
  if (key.length !== 32) throw Error('Invalid pairing key')
  const store = openStore(root)
  const used = new Map()
  const server = require('node:http').createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    try {
      if (
        req.method !== 'POST' ||
        req.url !== '/v2/sync' ||
        req.headers.host !== '127.0.0.1:' + server.address().port ||
        !/^chrome-extension:\/\/[a-p]{32}$/.test(req.headers.origin || '') ||
        req.headers['content-type'] !== 'application/octet-stream'
      )
        throw Error()
      const chunks = []
      let size = 0
      for await (const c of req) {
        if ((size += c.length) > 16 * 1024 * 1024) throw Error()
        chunks.push(c)
      }
      const packet = Buffer.concat(chunks),
        iv = packet.subarray(0, 12),
        nonce = iv.toString('hex')
      const dec = crypto.createDecipheriv('aes-256-gcm', key, iv)
      dec.setAAD(Buffer.from('insight/request'))
      dec.setAuthTag(packet.subarray(-16))
      const payload = JSON.parse(
        Buffer.concat([dec.update(packet.subarray(12, -16)), dec.final()]).toString(),
      )
      const now = Date.now()
      for (const [k, v] of used) if (v < now) used.delete(k)
      if (!Number.isSafeInteger(payload.at) || Math.abs(now - payload.at) > 60000 || used.has(nonce))
        throw Error()
      used.set(nonce, now + 125000)
      const reply = store.exchange(payload, getReport)
      const next = crypto.randomBytes(12),
        enc = crypto.createCipheriv('aes-256-gcm', key, next)
      enc.setAAD(Buffer.concat([Buffer.from('insight/response'), iv]))
      res.end(Buffer.concat([next, enc.update(JSON.stringify(reply)), enc.final(), enc.getAuthTag()]))
    } catch {
      res.writeHead(403)
      res.end()
    }
  })
  server.requestTimeout = 15000
  server.on('close', () => store.close())
  return server
}
let desktopStore,
  bridgeStarted = false,
  bridgeIssue
function connectDesktop() {
  if (bridgeStarted) return
  bridgeIssue = undefined
  if (!fs.existsSync(path.join(syncRoot, 'pair.key'))) return
  try {
    desktopStore = openStore(syncRoot)
    fs.writeFileSync(path.join(syncRoot, 'desktop.started'), String(Date.now()))
    bridgeStarted = true
    const listen = () => {
      try {
        const server = makeBridge(syncRoot)
        server.once('listening', () => { bridgeIssue = undefined })
        server.once('error', () => {
          bridgeIssue = 'listen'
          server.close()
          setTimeout(listen, 30000).unref()
        })
        server.listen(syncPort, '127.0.0.1').unref()
      } catch {
        bridgeIssue = 'bridge'
        setTimeout(listen, 30000).unref()
      }
    }
    listen()
  } catch {
    bridgeIssue = 'storage'
    desktopStore?.close()
    desktopStore = undefined
    bridgeStarted = false
  }
}

const uri = 'ui://usage/dashboard.html',
  mimeType = 'text/html;profile=mcp-app'
const tool = {
  name: 'usage_report',
  title: 'Codex Insight',
  description: '读取本机 Token 和缓存统计，额度快照失效或手动刷新时通过 Codex CLI 只读查询账户额度',
  inputSchema: {
    type: 'object',
    properties: { refreshQuota: { type: 'boolean' } },
    additionalProperties: false,
  },
  annotations: {
    readOnlyHint: true,
    openWorldHint: true,
    destructiveHint: false,
    idempotentHint: true,
  },
  _meta: {
    ui: { resourceUri: uri, visibility: ['app'] },
    'openai/ui': { entrypoints: [{ type: 'global' }] },
  },
}
function handle({ method, params }) {
  switch (method) {
    case 'initialize':
      if (params?.clientInfo) connectDesktop()
      return {
        protocolVersion: params.protocolVersion,
        capabilities: { tools: {}, resources: {} },
        serverInfo: { name: 'codex-insight', version: '3.2.2' },
      }
    case 'ping':
      return {}
    case 'tools/list':
      return {
        tools: [
          tool,
          {
            name: 'insight_updates',
            title: 'Codex Insight 更新',
            description: '查看更新状态、检查正式版或调整自动更新',
            inputSchema: {
              type: 'object',
              properties: {
                version: { type: 'string' },
                action: { type: 'string', enum: ['status', 'check', 'install', 'enable', 'notify', 'disable'] },
              },
              required: ['action'],
              additionalProperties: false,
            },
            annotations: { readOnlyHint: false, openWorldHint: true, destructiveHint: false },
            _meta: { ui: { visibility: ['app'] } },
          },
        ],
      }
    case 'resources/list':
      return { resources: [{ uri, mimeType, name: 'Codex Insight' }] }
    case 'resources/templates/list':
      return { resourceTemplates: [] }
    case 'resources/read':
      if (params.uri === uri)
        return {
          contents: [
            {
              uri,
              mimeType,
              text: fs.readFileSync(path.join(__dirname, 'dashboard.html'), 'utf8'),
            },
          ],
        }
      break
    case 'tools/call':
      if (params.name === 'usage_report') {
        const d = report()
        if (!d.accounts) refreshQuota(d, params.arguments?.refreshQuota === true)
        else {
          if (params.arguments?.refreshQuota === true && !checkingAccounts)
            checkingAccounts = checkAccounts(defaultHome)
              .then(
                () => { accountRefreshFailed = false },
                () => { accountRefreshFailed = true },
              )
              .finally(() => (checkingAccounts = null))
          if (checkingAccounts) d.quotaStatus = 'loading'
          else if (accountRefreshFailed) d.quotaStatus = 'saveFailed'
        }
        connectDesktop()
        if (bridgeIssue) d.syncIssue = bridgeIssue
        if (desktopStore)
          try {
            desktopStore.save(d)
            d.sync = desktopStore.read()
          } catch {
            d.syncIssue = 'storage'
          }
        if (d.syncIssue) d.syncError = true
        return { structuredContent: d, content: [{ type: 'text', text: '统计数据已加载' }] }
      }
  }
  throw Error('Unsupported request')
}
module.exports = {
  report,
  handle,
  aggregate,
  makeQuotaRefresh,
  refreshQuota,
  makeBridge,
  openStore,
  compactCodex,
  checkAccounts,
  saveAccounts,
  accountWindows,
  readAccounts,
  publicAccount,
  acceptSnapshot,
}
if (require.main === module) {
  if (process.argv.includes('--report')) console.log(JSON.stringify(report()))
  else if (process.argv.includes('--sync')) {
    const server = makeBridge(syncRoot).listen(syncPort, '127.0.0.1')
    if (process.argv.includes('--handoff')) {
      const start = Date.now()
      const tick = setInterval(() => {
        const marker = path.join(syncRoot, 'desktop.started')
        if (
          (fs.existsSync(marker) && Number(fs.readFileSync(marker, 'utf8')) > start) ||
          Date.now() - start > 86400000
        ) {
          clearInterval(tick)
          server.close()
        }
      }, 3000)
    }
  } else require('./launcher.cjs').start()
}
