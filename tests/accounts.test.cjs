const { test } = require('node:test')
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os')
const { PassThrough } = require('node:stream'),
  { EventEmitter } = require('node:events')
const {
  accountWindows,
  acceptSnapshot,
  publicAccount,
  report,
  openStore,
} = require('../plugins/codex-insight/server.cjs')
const A = '1111111111111111',
  B = '2222222222222222'
const now = 1700000000000
const windows = { primary: { window_minutes: 300, used_percent: 10, resets_at: now / 1000 + 600 } }
function temp(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mock-accounts-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  return root
}
test('quota verification through account/read before and after rateLimits, with no credential refresh', async () => {
  async function check(first, last) {
    const spawn = (cmd, args, opts) => {
      assert.equal(opts.env.CODEX_HOME, 'synthetic')
      const child = Object.assign(new EventEmitter(), {
        stdin: new PassThrough(),
        stdout: new PassThrough(),
      })
      child.stdin.on('data', (line) => {
        const { id, method, params } = JSON.parse(line)
        if (!id) return
        if (id === 3 || id === 4) {
          assert.equal(method, 'account/read')
          assert.equal(params.refreshToken, false)
        }
        if (id === 2) assert.equal(method, 'account/rateLimits/read')
        const email = id === 3 ? first : last
        const result =
          id === 2
            ? {
                rateLimits: {
                  primary: { windowDurationMins: 300, resetsAt: now / 1000 + 600, usedPercent: 10 },
                },
              }
            : { account: email === null ? null : { type: 'chatgpt', email, planType: 'plus' } }
        setImmediate(() => child.stdout.write(JSON.stringify({ id, result }) + '\n'))
      })
      return child
    }
    return accountWindows('synthetic', (x) => (x === A ? 'alpha' : 'beta'), spawn)
  }
  const good = await check(A, A)
  assert.equal(good.status, '有效')
  const a = acceptSnapshot({ pin: 'alpha', id: A }, good, now)
  assert.equal(publicAccount(a, now).periods[0].left, 90)
  assert.equal(publicAccount(a, now).periods[1].status, '未知')
  assert.equal((await check(A, B)).status, '无法核实')
  assert.equal((await check(null, B)).status, '未登录')
  assert.equal((await check('', B)).status, '无法核实')
  const b = acceptSnapshot({ id: B, pin: 'beta' }, good, now)
  assert.equal(b.status, '无法核实')
  assert.equal(b.windows, undefined)
  assert.equal(JSON.stringify(publicAccount(a, now)).includes('alpha'), false)
})
test('expired windows never show balances, failed checks retain the original verified timestamp', () => {
  const old = { id: A, status: '有效', windows, time: now, pin: 'a' }
  const after = acceptSnapshot(old, { status: '未登录' }, now + 50)
  assert.equal(after.time, now)
  assert.equal(publicAccount(after, now).status, '未登录')
  assert.equal(publicAccount(old, now + 601000).periods[0].left, null)
  assert.equal(publicAccount(old, now + 601000).status, '已过期')
  assert.equal(publicAccount({ id: B }, now).status, '未知')
})
test('legacy session records stay unassigned until bound; rollback restores identical totals', (t) => {
  const root = temp(t)
  fs.mkdirSync(path.join(root, 'sessions'))
  for (const [i, id] of ['one', 'two', 'old'].entries()) {
    const timestamp = new Date(now).toISOString(),
      payload = {
        type: 'token_count',
        info: { total_token_usage: { total_tokens: i + 1 }, last_token_usage: { total_tokens: i + 1 } },
      }
    fs.writeFileSync(
      path.join(root, 'sessions', id + '.jsonl'),
      [
        { timestamp, type: 'session_meta', payload: { id } },
        { type: 'event_msg', timestamp, payload },
      ]
        .map((r) => JSON.stringify(r))
        .join('\n'),
    )
  }
  const total = (d) => d.groups[3].reduce((n, r) => n + r.total, 0)
  assert.equal(total(report(root)), 6)
  const file = path.join(root, 'insight-accounts.json')
  fs.writeFileSync(
    file,
    JSON.stringify({ entries: [{ id: A }, { id: B }], bindings: { one: A, two: B } }),
  )
  for (let i = 0; i < 2; i++) {
    const d = report(root)
    assert.deepEqual(
      [A, B, 'unknown'].map((k) => total(d.partitions[k])),
      [1, 2, 3],
    )
  }
  fs.unlinkSync(file)
  assert.equal(total(report(root)), 6)
})
test('only explicitly bound records deduplicate across profiles and old database is untouched', (t) => {
  const root = temp(t)
  const old = path.join(root, 'usage.sqlite')
  fs.writeFileSync(old, 'sentinel')
  const store = openStore(root)
  try {
    const row = { day: '2026-12-01', id: 'same', role: 'user', tokens: 10 }
    const send = (id, browser, owner, tokens) =>
      store.exchange(
        {
          id: id.repeat(36),
          browser,
          revision: require('node:crypto').randomUUID(),
          rows: [{ ...row, owner, tokens }],
        },
        () => ({ activity: [], updated: new Date().toISOString(), limits: {} }),
      )
    send('a', 'Chrome', undefined, 10)
    const oldViews = send('b', 'Edge', undefined, 20).byAccount
    assert.equal(oldViews.unknown.ChatGPT[row.day], undefined)
    assert.equal(oldViews['unknown-Chrome-' + 'a'.repeat(36)].Chrome[row.day].input, 10)
    assert.equal(oldViews['unknown-Edge-' + 'b'.repeat(36)].Edge[row.day].input, 20)
    send('a', 'Chrome', A, 10)
    const split = send('b', 'Edge', B, 20)
    assert.equal(split.byAccount[A].ChatGPT[row.day].input, 10)
    assert.equal(split.byAccount[B].ChatGPT[row.day].input, 20)
    assert.equal(send('b', 'Edge', A, 10).byAccount[A].ChatGPT[row.day].input, 10)
    assert.equal(fs.readFileSync(old, 'utf8'), 'sentinel')
  } finally {
    store.close()
  }
})

test('two independent homes refresh against their own pin, switched identity retains old snapshot', async (t) => {
  const root = temp(t),
    { saveAccounts, checkAccounts, readAccounts } = require('../plugins/codex-insight/server.cjs')
  const salt = 'synthetic'
  const pin = (x) => require('node:crypto').createHmac('sha256', salt).update(x).digest('hex')
  const entries = [A, B].map((id) => ({ home: path.join(root, id), id, pin: pin(id) }))
  for (const a of entries) fs.mkdirSync(a.home)
  saveAccounts(root, { entries, salt, bindings: {} }, null)
  const mock = (home, hash) =>
    Promise.resolve({
      status: '有效',
      plan: 'plus',
      pin: hash(path.basename(home)),
      windows: { primary: { ...windows.primary, used_percent: home.endsWith(A) ? 30 : 75 } },
    })
  await checkAccounts(root, null, mock)
  const before = readAccounts(root).entries
  assert.deepEqual(
    before.map((a) => a.windows.primary.used_percent),
    [30, 75],
  )
  await checkAccounts(root, B, (_, hash) => mock(entries[0].home, hash))
  const after = readAccounts(root).entries
  assert.equal(after[1].status, '无法核实')
  assert.equal(after[1].time, before[1].time)
  assert.equal(after[1].windows.primary.used_percent, 75)
  assert.deepEqual(after[0], before[0])
  assert.throws(() => saveAccounts(root, {}, null))
})

test('v3.1 SQLite migration is read-only, idempotent and reconciles the first browser upload', (t) => {
  const root = temp(t),
    file = path.join(root, 'usage.sqlite')
  const legacy = new (require('node:sqlite').DatabaseSync)(file)
  const id = 'a'.repeat(36),
    rows = [{ id: 'legacy', role: 'user', tokens: 19, day: '2026-12-02' }]
  legacy.exec('CREATE TABLE profiles(id TEXT,browser TEXT,seen INTEGER,revision TEXT,body TEXT)')
  legacy
    .prepare('INSERT INTO profiles VALUES(?,?,?,?,?)')
    .run(id, 'Chrome', 1, 'old', JSON.stringify(rows))
  legacy.close()
  const bytes = fs.readFileSync(file)
  for (let i = 0; i < 2; i++) {
    const db = openStore(root)
    try {
      const view = db.read().byAccount['unknown-Chrome-' + id]
      assert.equal(view.Chrome[rows[0].day].input, 19)
      const result = db.exchange({ browser: 'Chrome', id, revision: 'b'.repeat(36), rows }, () => ({
        activity: [],
        updated: new Date().toISOString(),
        limits: {},
      }))
      assert.equal(result.byAccount['unknown-Chrome-' + id].Chrome[rows[0].day].input, 19)
    } finally {
      db.close()
    }
    assert.deepEqual(fs.readFileSync(file), bytes)
  }
})
