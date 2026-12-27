const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const plugin = path.resolve(__dirname, '../plugins/codex-insight')
const { updater, newer, digest, files } = require(path.join(plugin, 'launcher.cjs'))
const bundled = require('../package.json').version
function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'insight-updates-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  let clock = 1700000000000
  const ctx = { root, count: 0, advance: () => (clock += 86400000) }
  ctx.publish = (version = '9.0.0', mutate = () => {}) => {
    const payload = {
      version,
      format: 1,
      files: Object.fromEntries(
        files.map((f) => [
          f,
          fs.readFileSync(path.join(plugin, f), 'utf8').replaceAll(bundled, version),
        ]),
      ),
    }
    mutate(payload)
    ctx.asset = Buffer.from(JSON.stringify(payload))
    const name = 'codex-insight-runtime-' + version + '.json'
    ctx.release = {
      tag_name: 'v' + version,
      draft: false,
      prerelease: false,
      published_at: '2026-01-01',
      assets: [
        {
          name,
          digest: digest(ctx.asset),
          browser_download_url:
            'https://github.com/2506404058/codex-insight/releases/download/v' +
            version +
            '/' +
            name,
        },
      ],
    }
  }
  ctx.publish()
  ctx.open = () =>
    updater({
      root,
      now: () => clock,
      get: async (url) => {
        ctx.count++
        return url.endsWith('/latest') ? Buffer.from(JSON.stringify(ctx.release)) : ctx.asset
      },
    })
  return ctx
}
test('strict numeric release ordering', () => {
  assert(newer('2.10.0', '2.9.9'))
  for (const v of ['2.3.0-rc.1', '02.5.0', '../3.0.0', '1.9.0', '2.2.0']) assert(!newer(v, '2.2.0'))
})
test('no draft, preview, stale release or unexpected asset origin', async (t) => {
  const x = setup(t),
    u = x.open()
  for (const patch of [
    { draft: true },
    { prerelease: true },
    { tag_name: 'v8.1.0-beta' },
    { tag_name: 'v1.0.0' },
    { assets: [] },
    { assets: [{ ...x.release.assets[0], browser_download_url: 'https://example.org/file' }] },
  ]) {
    x.publish()
    Object.assign(x.release, patch)
    await u.check(true)
  }
  assert.equal(x.count, 6)
  assert.equal(u.status().version, bundled)
})
test('daily throttle persists, manual check bypasses schedule, opt-out persists', async (t) => {
  const x = setup(t)
  x.release.draft = true
  await x.open().check()
  await x.open().check()
  assert.equal(x.count, 1)
  x.advance()
  await x.open().check()
  assert.equal(x.count, 2)
  x.open().toggle(false)
  x.advance()
  await x.open().check()
  assert.equal(x.count, 2)
  await x.open().check(true)
  assert.equal(x.count, 3)
  assert.equal(x.open().status().enabled, false)
})
test('checksum failure or failing self-test never replaces the installed service', async (t) => {
  const x = setup(t),
    u = x.open()
  x.asset[0] ^= 1
  await u.check()
  assert.equal(u.status().version, bundled)
  x.publish('9.0.0', (p) => (p.files['server.cjs'] = 'bad js!'))
  await u.check(true)
  assert.equal(u.status().version, bundled)
  assert(!fs.existsSync(path.join(x.root, 'v9.0.0')))
})
test('install, back up, restart, then recover the previous version after a broken launch', async (t) => {
  const x = setup(t),
    u = x.open()
  await Promise.all([u.check(), u.check()])
  assert.equal(x.count, 2)
  assert.equal(u.status().version, '9.0.0')
  assert.equal(u.dispatch({ method: 'initialize', params: {} }).serverInfo.version, '9.0.0')
  assert(fs.readdirSync(x.root).some((n) => n.startsWith('backup-' + bundled)))
  assert.equal(x.open().status().version, '9.0.0')
  x.publish('9.1.0')
  await u.check(true)
  assert.equal(u.status().version, '9.1.0')
  fs.writeFileSync(path.join(x.root, 'v9.1.0', 'server.cjs'), 'invalid code')
  assert.equal(x.open().status().version, '9.0.0')
  assert.equal(x.open().status().version, '9.0.0')
})
test('offline check leaves the dashboard usable and releases the lock', async (t) => {
  const x = setup(t),
    u = updater({
      root: x.root,
      get: async () => {
        throw Error('offline')
      },
    })
  await u.check()
  assert.equal(u.status().version, bundled)
  assert.match(u.status().message, /失败/)
  assert(!fs.existsSync(path.join(x.root, 'update.lock')))
  assert.equal(u.dispatch({ method: 'tools/list' }).tools[1].name, 'insight_updates')
})
