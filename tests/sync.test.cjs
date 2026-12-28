const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  crypto = require('node:crypto')
const { openStore, makeBridge } = require('../plugins/codex-insight/server.cjs')
function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'insight-test-'))
  fs.writeFileSync(path.join(root, 'pair.key'), crypto.randomBytes(32))
  return root
}
const sample = {
  day: '2026-12-01',
  id: 'm',
  owner: '1111111111111111',
  role: 'assistant',
  tokens: 10,
  source: 'live',
  dated: false,
}
const profile = (browser, rows) => ({
  id: crypto.randomUUID(),
  revision: crypto.randomUUID(),
  browser,
  rows,
})
const report = () => ({
  activity: [{ date: '2026-12-01', total: 20, project: 'never-export' }],
  updated: new Date().toISOString(),
  limits: {},
})
test('merges two browsers, corrects dates, persists revisions and clears only one profile', (t) => {
  const root = setup(t)
  let store = openStore(root)
  t.after(() => {
    store.close()
    fs.rmSync(root, { recursive: true, force: true })
  })
  const chrome = profile('Chrome', [sample]),
    edge = profile('Edge', [{ ...sample, dated: true, source: 'import', day: '2026-11-15', tokens: 7 }])
  assert.deepEqual(store.exchange({ ...chrome, rows: undefined }, report), { resend: true })
  store.exchange(chrome, report)
  const both = store.exchange(edge, report)
  assert.equal(both.byAccount['1111111111111111'].ChatGPT['2026-11-15'].output, 7)
  assert.equal(both.byAccount['1111111111111111'].ChatGPT[sample.day], undefined)
  assert.equal(both.byAccount['1111111111111111'].Chrome[sample.day].output, 10)
  assert.ok(!JSON.stringify(both).includes('never-export'))
  store.close()
  store = openStore(root)
  assert.deepEqual(store.exchange({ ...chrome, rows: undefined }, report).web, both.web)
  assert.throws(() => store.exchange({ ...edge, rows: [{ ...sample, tokens: -1 }] }, report))
  assert.deepEqual(store.read().web, both.web)
  assert.equal(
    store.exchange({ ...edge, rows: [] }, report).byAccount['1111111111111111'].ChatGPT[sample.day]
      .output,
    10,
  )
})
test('loopback rejects invalid origins, credentials and replays', async (t) => {
  const root = setup(t)
  const server = makeBridge(root, report)
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  t.after(
    () =>
      new Promise((resolve) =>
        server.close(() => {
          fs.rmSync(root, { recursive: true, force: true })
          resolve()
        }),
      ),
  )
  const url = 'http://127.0.0.1:' + server.address().port + '/v2/sync'
  const send = (body, origin = 'chrome-extension://' + 'a'.repeat(32)) =>
    fetch(url, { method: 'POST', body, headers: { origin, 'Content-Type': 'application/octet-stream' } })
  const key = fs.readFileSync(path.join(root, 'pair.key'))
  const iv = crypto.randomBytes(12)
  const enc = crypto.createCipheriv('aes-256-gcm', key, iv)
  enc.setAAD(Buffer.from('insight/request'))
  const packet = Buffer.concat([
    iv,
    enc.update(JSON.stringify({ ...profile('Chrome', [sample]), at: Date.now() })),
    enc.final(),
    enc.getAuthTag(),
  ])
  assert.equal((await send(packet, 'https://chatgpt.com')).status, 403)
  assert.equal((await send(crypto.randomBytes(60))).status, 403)
  assert.equal((await send(packet)).status, 200)
  assert.equal((await send(packet)).status, 403)
})
