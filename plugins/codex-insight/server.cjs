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
          for (const m of cmd.matchAll(/skills[\\/]([a-z0-9_.-]+)[\\/]SKILL\.md/gi))
            bump(a.skills, m[1])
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
    if (!fs.existsSync(dir)) continue
    for (const rel of fs.readdirSync(dir, { recursive: true })) {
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
  return aggregate(sessions, skipped)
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
        if (!m.has(r.name))
          m.set(r.name, { name: r.name, input: 0, output: 0, cached: 0, total: 0 })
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
function accountWindows() {
  return new Promise((resolve, reject) => {
    const child = require('node:child_process').spawn('codex', ['app-server'], {
      cwd: os.homedir(),
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
    })
    let done = false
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
    const send = (method, id, params) =>
      child.stdin.write(JSON.stringify({ method, id, params }) + '\n')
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
          send('account/rateLimits/read', 2)
        } else if (msg.id === 2) {
          const q = msg.result?.rateLimitsByLimitId?.codex ?? msg.result?.rateLimits
          if (!q || (q.limitId && q.limitId !== 'codex')) return finish()
          const convert = (w) =>
            Number.isFinite(w?.usedPercent) &&
            Number.isFinite(w?.resetsAt) &&
            w.windowDurationMins > 0
              ? {
                  used_percent: Math.min(100, Math.max(0, w.usedPercent)),
                  window_minutes: w.windowDurationMins,
                  resets_at: w.resetsAt,
                }
              : null
          const primary = convert(q.primary),
            secondary = convert(q.secondary)
          finish(primary || secondary ? { primary, secondary } : null)
        }
      })
    send('initialize', 1, { clientInfo: { name: 'codex-insight', version: '2.3.2' } })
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
      return {
        protocolVersion: params.protocolVersion,
        capabilities: { tools: {}, resources: {} },
        serverInfo: { name: 'codex-insight', version: '2.3.2' },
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
                action: { type: 'string', enum: ['status', 'check', 'enable', 'disable'] },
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
        const d = refreshQuota(report(), params.arguments?.refreshQuota === true)
        return { structuredContent: d, content: [{ type: 'text', text: '统计数据已加载' }] }
      }
  }
  throw Error('Unsupported request')
}
module.exports = { report, handle, aggregate, makeQuotaRefresh, refreshQuota }
if (require.main === module) {
  if (process.argv.includes('--report')) console.log(JSON.stringify(report()))
  else require('./launcher.cjs').start()
}
