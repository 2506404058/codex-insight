const { test, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')

// node --test isolates this file. Load the server only after redirecting CODEX_HOME.
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'insight-diagnostics-'))
after(() => fs.rmSync(home, { recursive: true, force: true }))
process.env.CODEX_HOME = home
const { report, handle } = require('../plugins/codex-insight/server.cjs')
const config = path.join(home, 'insight-accounts.json')
const fixture = JSON.stringify({ entries: [{ id: '1111111111111111' }], bindings: {} })
fs.writeFileSync(config, fixture)
const load = (refreshQuota = false) =>
  handle({
    method: 'tools/call',
    params: { name: 'usage_report', arguments: { refreshQuota } },
  }).structuredContent

test('a broken session directory does not hide archived sessions or expose local paths', () => {
  const root = fs.mkdtempSync(path.join(home, 'logs-'))
  assert.equal(report(root).skipped, 0)
  fs.writeFileSync(path.join(root, 'sessions'), 'not a directory')
  fs.mkdirSync(path.join(root, 'archived_sessions'))
  fs.writeFileSync(path.join(root, 'archived_sessions', 'sample.jsonl'),
    JSON.stringify({ type: 'session_meta', payload: { id: 'sample' } }))
  const result = report(root)
  assert.equal(result.skipped, 1)
  assert.equal(result.sessions, 1)
  assert.ok(!JSON.stringify(result).includes(path.basename(root)))
})

test('a locked account file reports failure until a successful manual retry', async () => {
  fs.writeFileSync(config + '.lock', '')
  assert.equal(load(true).quotaStatus, 'loading')
  await new Promise(setImmediate)
  assert.equal(load().quotaStatus, 'saveFailed')
  assert.equal(fs.readFileSync(config, 'utf8'), fixture)
  fs.unlinkSync(config + '.lock')
  assert.equal(load(true).quotaStatus, 'loading')
  await new Promise(setImmediate)
  assert.equal(load().quotaStatus, undefined)
})

test('sync storage errors preserve local data and clear when unpaired', () => {
  const root = path.join(home, 'codex-insight-sync')
  fs.mkdirSync(root)
  const db = path.join(root, 'accounts-v2.sqlite')
  fs.mkdirSync(db)
  fs.writeFileSync(path.join(root, 'pair.key'), Buffer.alloc(32))
  const result = load()
  assert.equal(result.syncError, true)
  assert.equal(result.syncIssue, 'storage')
  assert.ok(result.groups)
  assert.ok(!JSON.stringify(result).includes(path.basename(home)))
  fs.unlinkSync(path.join(root, 'pair.key'))
  assert.equal(load().syncIssue, undefined)
})

test('release versions match the extension, plugin, MCP cache path, server and dashboard', () => {
  const { version } = require('../package.json')
  assert.equal(require('../extension/manifest.json').version, version)
  assert.equal(require('../plugins/codex-insight/.codex-plugin/plugin.json').version, version)
  const cli = require('../plugins/codex-insight/.mcp.json').mcpServers['codex-insight']
  assert.ok(cli.args[1].includes("'" + version + "'"))
  assert.equal(handle({ method: 'initialize', params: {} }).serverInfo.version, version)
  const html = handle({ method: 'resources/read', params: { uri: 'ui://usage/dashboard.html' } }).contents[0].text
  assert.ok(html.includes('id="version">v' + version + '<'))
  assert.ok(html.includes("version: '" + version + "'"))
})
