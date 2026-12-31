const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const crypto = require('node:crypto')
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519')
const plugin = path.resolve(__dirname, '../plugins/codex-insight')
const { updater, newer, digest, files } = require(path.join(plugin, 'launcher.cjs'))
const bundled = require('../package.json').version
async function unavailable() {
  throw Object.assign(Error('gh not installed'), { code: 'ENOENT' })
}
function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'insight-updates-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  let clock = 1700000000000
  const ctx = { root, count: 0, advance: () => (clock += 86400000) }
  ctx.publish = (version = '9.0.0', mutate = () => {}) => {
    const payload = {
      version,
      format: 2,
      files: Object.fromEntries(
        files.map((f) => [
          f,
          fs.readFileSync(path.join(plugin, f), 'utf8').replaceAll(bundled, version),
        ]),
      ),
    }
    mutate(payload)
    payload.signature = crypto.sign(null, Buffer.from(JSON.stringify(payload)), privateKey).toString('base64')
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
      publicKey,
      root,
      now: () => clock,
      getCliRelease: unavailable,
      get: async (url) => {
        ctx.count++
        return url.endsWith('/latest') ? Buffer.from(JSON.stringify(ctx.release)) : ctx.asset
      },
    })
  return ctx
}
test('anonymous quota exhaustion shows reset time without raw responses', async (t) => {
  const x = setup(t)
  const reset = 1800000000
  t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response('private response', {
        status: 403,
        headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset) },
      }),
  )
  const u = updater({ root: x.root, now: () => 1700000000000, getCliRelease: unavailable })
  await u.check()
  assert.equal(u.status().channel, '匿名')
  assert(u.status().message.includes(new Date(reset * 1000).toLocaleString('zh-CN')))
  assert(!u.status().message.includes('private response'))
})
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
  u.toggle(true)
  x.asset[0] ^= 1
  await u.check()
  assert.equal(u.status().version, bundled)
  x.publish('9.0.0', (p) => (p.files['server.cjs'] = 'bad js!'))
  x.advance()
  await u.check()
  assert.equal(x.count, 4)
  assert.equal(u.status().version, bundled)
  assert(!fs.existsSync(path.join(x.root, 'v9.0.0')))
})
test('install, back up, restart, then recover the previous version after a broken launch', async (t) => {
  const x = setup(t),
    u = x.open()
  u.toggle(true)
  await Promise.all([u.check(), u.check()])
  assert.equal(x.count, 2)
  assert.equal(u.status().version, '9.0.0')
  assert.equal(u.dispatch({ method: 'initialize', params: {} }).serverInfo.version, '9.0.0')
  assert(fs.readdirSync(x.root).some((n) => n.startsWith('backup-' + bundled)))
  assert.equal(x.open().status().version, '9.0.0')
  x.publish('9.1.0')
  await u.check(true)
  await u.check(true, '9.1.0')
  assert.equal(u.status().version, '9.1.0')
  fs.writeFileSync(path.join(x.root, 'v9.1.0', 'server.cjs'), 'invalid code')
  assert.equal(x.open().status().version, '9.0.0')
  assert.equal(x.open().status().version, '9.0.0')
})
test('offline check leaves the dashboard usable and releases the lock', async (t) => {
  const x = setup(t),
    u = updater({
      root: x.root,
      getCliRelease: unavailable,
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

test('checks prefer gh by default for metadata only, including manual checks', async (t) => {
  const x = setup(t)
  let count = 0
  const urls = []
  const u = updater({
    root: x.root,
    publicKey,
    getCliRelease: async () => {
      count++
      return JSON.stringify(x.release)
    },
    get: async (url) => {
      urls.push(url)
      return x.asset
    },
  })
  u.toggle(true)
  await u.check()
  await u.check()
  await u.check(true)
  assert.equal(count, 2)
  assert.deepEqual(urls, [x.release.assets[0].browser_download_url])
  assert.equal(u.status().version, '9.0.0')
  assert.equal(u.status().channel, 'GitHub CLI')
})

test('logged-out gh falls back to anonymous without caching credentials or diagnostics', async (t) => {
  const x = setup(t)
  const urls = []
  const u = updater({
    root: x.root,
    getCliRelease: async () => {
      throw Object.assign(Error('private diagnostics'), { code: 4, stderr: 'gh auth login' })
    },
    get: async (url) => {
      urls.push(url)
      return JSON.stringify({ ...x.release, tag_name: 'v' + bundled })
    },
  })
  await u.check()
  await u.check(true)
  assert.deepEqual(
    urls,
    Array(2).fill('https://api.github.com/repos/2506404058/codex-insight/releases/latest'),
  )
  assert.equal(u.status().channel, '匿名')
  assert.equal(u.status().launcherVersion, bundled)
  assert(!fs.readFileSync(path.join(x.root, 'state.json'), 'utf8').includes('private diagnostics'))
})
test('credential changes are picked up at the next check', async (t) => {
  const x = setup(t)
  let loggedIn = false
  const metadata = JSON.stringify({ ...x.release, tag_name: 'v' + bundled })
  const u = updater({
    root: x.root,
    getCliRelease: async () => (loggedIn ? metadata : unavailable()),
    get: async () => metadata,
  })
  await u.check()
  assert.equal(u.status().channel, '匿名')
  loggedIn = true
  await u.check(true)
  assert.equal(u.status().channel, 'GitHub CLI')
})
test('do not retry forbidden, throttled or malformed responses anonymously', async (t) => {
  for (const failure of ['HTTP 403', 'HTTP 429', 'invalid JSON']) {
    const x = setup(t)
    let count = 0
    const u = updater({
      root: x.root,
      getCliRelease: async () => {
        if (failure === 'invalid JSON') return failure
        throw Object.assign(Error('denied'), { stderr: failure })
      },
      get: async () => {
        count++
      },
    })
    await u.check()
    assert.equal(count, 0)
    assert.match(u.status().message, /失败/)
  }
})

test('old implicit consent becomes notify-only, manual install needs the offered version', async (t) => {
  const x = setup(t)
  const state = path.join(x.root, 'state.json')
  assert.equal(x.open().status().mode, 'notify')
  fs.writeFileSync(state, JSON.stringify({ enabled: false }))
  assert.equal(x.open().status().mode, 'off')
  fs.writeFileSync(state, JSON.stringify({ enabled: true }))
  const u = x.open()
  assert.equal(u.status().enabled, false)
  await u.check()
  assert.equal(x.count, 1)
  assert.equal(u.status().available, '9.0.0')
  await assert.rejects(u.check(true, '9.0.1'))
  x.publish('9.1.0')
  await u.check(true, '9.0.0')
  assert.equal(x.count, 2)
  assert.equal(u.status().version, bundled)
  await u.check(true, '9.1.0')
  assert.equal(u.status().version, '9.1.0')
  assert.equal(x.open().status().mode, 'notify')
  assert.equal(u.status().available, null)
})

test('a matching GitHub digest cannot substitute for a valid trusted signature', async (t) => {
  const x = setup(t), u = x.open()
  u.toggle(true)
  for (const change of [
    p => { delete p.signature },
    p => { p.format = 1 },
    p => { p.files['server.cjs'] += '\n// changed' },
    p => { p.files['dashboard.html'] += ' ' },
    p => { p.signature = 'invalid' },
    p => {
      delete p.signature
      const other = crypto.generateKeyPairSync('ed25519')
      p.signature = crypto.sign(null, Buffer.from(JSON.stringify(p)), other.privateKey).toString('base64')
    },
  ]) {
    x.publish()
    const payload = JSON.parse(x.asset)
    change(payload)
    x.asset = Buffer.from(JSON.stringify(payload))
    x.release.assets[0].digest = digest(x.asset)
    x.advance()
    await u.check()
    assert.match(u.status().message, /失败/)
    assert.equal(u.status().version, bundled)
    assert.ok(!fs.existsSync(path.join(x.root, 'v9.0.0')))
  }
  assert.equal(x.count, 12)
})

test('cached valid JavaScript with an altered dashboard cannot run on restart', async (t) => {
  const x = setup(t), u = x.open()
  u.toggle(true)
  await u.check()
  fs.appendFileSync(path.join(x.root, 'v9.0.0', 'dashboard.html'), ' ')
  assert.equal(x.open().status().version, bundled)
})

test('disabling auto-install during download cancels activation', async (t) => {
  const x = setup(t)
  const u = updater({
    root: x.root, publicKey,
    getCliRelease: async () => JSON.stringify(x.release),
    get: async () => {
      u.setMode('notify')
      return x.asset
    },
  })
  u.toggle(true)
  await u.check()
  assert.equal(u.status().version, bundled)
  assert.equal(u.status().mode, 'notify')
})
