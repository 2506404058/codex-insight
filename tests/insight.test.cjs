const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path')
const { spawnSync } = require('node:child_process')
const { report } = require('../plugins/codex-insight/server.cjs')
const demo = require('../scripts/demo.cjs')
const { createServer, browserPage } = require('../scripts/serve.cjs')
function home(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'insight-test-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}
function fixture(t) {
  const root = home(t),
    timestamp = new Date().toISOString()
  const file = path.join(root, 'sessions', '2026', 'test.jsonl')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const lines = []
  const push = (type, payload) => lines.push(JSON.stringify({ timestamp, type, payload }))
  const usage = (total, input, cached) =>
    push('event_msg', {
      type: 'token_count',
      rate_limits: {
        primary: {
          window_minutes: 300,
          used_percent: 31,
          resets_at: 2111111111,
          secret: 'private',
        },
      },
      info: {
        total_token_usage: { total_tokens: total },
        last_token_usage: {
          input_tokens: input,
          cached_input_tokens: cached,
          output_tokens: 5,
          total_tokens: input + 5,
        },
      },
    })
  push('session_meta', { id: 'private', cwd: '/private/project' })
  push('turn_context', { model: 'A' })
  push('event_msg', {
    type: 'item_completed',
    started_at_ms: 1,
    completed_at_ms: 13,
    item: { type: 'CommandExecution', command: ['node', 'private'] },
  })
  usage(105, 100, 100)
  usage(105, 100, 100)
  push('turn_context', { model: 'B' })
  usage(1010, 900, 0)
  fs.writeFileSync(file, lines.join('\n') + '\n{')
  return { root, file }
}
test('empty log home has no invented totals or limits', (t) => {
  const d = report(home(t))
  assert.equal(d.sessions, 0)
  assert.equal(d.cacheSummary[0].cacheHitPercent, null)
  assert.equal(Object.keys(d.limits).length, 0)
})
test('deduplicates snapshots, weights cached input and excludes raw fields', (t) => {
  const { root, file } = fixture(t)
  fs.mkdirSync(path.join(root, 'archived_sessions'))
  fs.copyFileSync(file, path.join(root, 'archived_sessions', 'copy.jsonl'))
  const r = report(root)
  assert.equal(r.sessions, 1)
  assert.equal(r.cacheSummary[0].cacheHitPercent, 10)
  assert.equal(r.trend[6], 1010)
  assert.equal(r.activity[0].times.工具, 12)
  assert.equal(r.limits.codex.primary.used_percent, 31)
  assert.equal(r.cacheTrend[0].points[0].cacheHitPercent, null)
  assert(!JSON.stringify(r).includes('private'))
})
test('refresh picks up changes and removed files', (t) => {
  const { root, file } = fixture(t)
  assert.equal(report(root).sessions, 1)
  fs.writeFileSync(file, '')
  assert.equal(report(root).trend[6], 0)
  fs.unlinkSync(file)
  assert.equal(report(root).sessions, 0)
})
test('each model series reconciles with the seven-day totals', () => {
  const d = demo()
  for (const [i, n] of d.trend.entries())
    assert.equal(
      n,
      d.cacheTrend.slice(1).reduce((sum, s) => sum + s.points[i].total, 0),
    )
  assert.equal(
    d.groups[1].reduce((s, r) => s + r.total, 0),
    d.trend.reduce((s, n) => s + n, 0),
  )
})
test('plugin responds over stdio and stays app-only', (t) => {
  const { root } = fixture(t)
  const methods = ['initialize', 'tools/list', 'resources/read', 'tools/call']
  const input =
    methods
      .map((method, i) =>
        JSON.stringify({
          id: i + 1,
          jsonrpc: '2.0',
          method,
          params: {
            protocolVersion: '2025-06-18',
            uri: 'ui://usage/dashboard.html',
            name: 'usage_report',
          },
        }),
      )
      .join('\n') + '\n'
  const dir = path.resolve(__dirname, '../plugins/codex-insight')
  const cli = require('../plugins/codex-insight/.mcp.json').mcpServers['codex-insight']
  const r = spawnSync(
    process.execPath,
    cli.args.map((s) => (s === '${PLUGIN_ROOT}' ? dir : s)),
    { input, encoding: 'utf8', env: { ...process.env, CODEX_HOME: root } },
  )
  assert.equal(r.status, 0, r.stderr)
  const [init, tools, page, result] = r.stdout
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line).result)
  const version = require('../package.json').version
  assert.equal(init.serverInfo.version, version)
  assert.equal(require('../plugins/codex-insight/.codex-plugin/plugin.json').version, version)
  assert(cli.args.join(' ').includes(version))
  assert.deepEqual(tools.tools[0]._meta.ui.visibility, ['app'])
  assert.equal(tools.tools[0]._meta['openai/ui'].entrypoints[0].type, 'global')
  assert.match(page.contents[0].text, /ui\/initialize/)
  assert.equal(result.structuredContent.trend[6], 1010)
  for (const html of [page.contents[0].text, browserPage()])
    for (const [, code] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) new Function(code)
})
test('local dashboard serves same-origin requests only', async (t) => {
  const server = createServer(demo)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port
  const page = await (await fetch(url)).text()
  assert.match(page, /Codex Insight/)
  assert.doesNotMatch(page, /ui\/initialize/)
  assert.equal((await fetch(url + '/data')).status, 403)
  const headers = { 'X-Insight': 'dashboard' }
  assert.equal(
    (await fetch(url + '/data', { headers: { ...headers, Origin: 'https://example.org' } })).status,
    403,
  )
  assert.equal((await (await fetch(url + '/data', { headers })).json()).demo, true)
})

test('expired quotas trigger one lookup and newer sessions supersede it', async () => {
  let now = 200000,
    calls = 0
  const refresh = require('../plugins/codex-insight/server.cjs').makeQuotaRefresh(
    async () => {
      calls++
      return { primary: { used_percent: 7, window_minutes: 300, resets_at: 500 } }
    },
    () => now,
  )
  const old = () => ({
    limits: {
      codex: {
        time: new Date(100000).toISOString(),
        primary: { used_percent: 100, resets_at: 199 },
      },
    },
  })
  assert.equal(refresh(old()).quotaStatus, 'loading')
  refresh(old())
  await new Promise(setImmediate)
  assert.equal(calls, 1)
  const live = refresh(old())
  assert.equal(live.limits.codex.primary.used_percent, 7)
  assert.equal(live.quotaStatus, 'ok')
  now += 10000
  const newer = {
    limits: {
      codex: { time: new Date(now).toISOString(), primary: { used_percent: 9, resets_at: 500 } },
    },
  }
  assert.equal(refresh(newer).limits.codex.primary.used_percent, 9)
  assert.equal(refresh(newer, true).quotaStatus, 'loading')
  await new Promise(setImmediate)
  assert.equal(calls, 2)
})
test('offline after reset preserves the snapshot and throttles retries', async () => {
  let count = 0
  const refresh = require('../plugins/codex-insight/server.cjs').makeQuotaRefresh(async () => {
    count++
    throw Error('unavailable')
  })
  const d = { limits: { codex: { secondary: { used_percent: 99, resets_at: 1 } } } }
  refresh(d)
  await new Promise(setImmediate)
  assert.equal(refresh(d).quotaStatus, 'failed')
  assert.equal(count, 1)
  assert.equal(d.limits.codex.secondary.used_percent, 99)
})

test('missing windows refresh automatically and new logs clear a failed lookup', async () => {
  const now = 200000
  const refresh = require('../plugins/codex-insight/server.cjs').makeQuotaRefresh(
    async () => {
      throw Error('offline')
    },
    () => now,
  )
  const missing = { limits: { codex: { primary: null, secondary: null } } }
  assert.equal(refresh(missing).quotaStatus, 'loading')
  await new Promise(setImmediate)
  assert.equal(refresh(missing).quotaStatus, 'failed')
  const fresh = {
    time: new Date(now + 1).toISOString(),
    primary: { used_percent: 0, resets_at: 400 },
  }
  assert.equal(refresh({ limits: { codex: fresh } }).quotaStatus, 'ok')
})
