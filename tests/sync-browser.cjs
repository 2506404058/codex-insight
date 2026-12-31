// Optional: use disposable Chrome for Testing and Edge profiles, never live sessions.
const { chromium } = require('playwright')
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'insight-e2e-'))
const ext = path.join(tmp, 'extension')
fs.cpSync(path.resolve(__dirname, '../extension'), ext, {
  recursive: true,
  filter: (f) => path.basename(f) !== 'pair.json',
})
process.env.CODEX_HOME = tmp
execFileSync(process.execPath, [path.resolve(__dirname, '../scripts/pair.cjs'), ext])
const { makeBridge, handle } = require('../plugins/codex-insight/server.cjs')
const root = path.join(tmp, 'codex-insight-sync')
const contexts = []
const date = new Date().toLocaleDateString('sv-SE')
const report = () => ({
  activity: [],
  partitions: {
    1111111111111111: {
      activity: [{ date, total: 957 }],
      limits: {
        codex: {
          primary: {
            window_minutes: 300,
            used_percent: 35,
            resets_at: Math.floor(Date.now() / 1000) + 300,
          },
        },
      },
    },
  },
  accounts: [
    {
      id: '1111111111111111',
      status: '有效',
      plan: 'plus',
      time: Date.now(),
      periods: [{ minutes: 300, left: 65, reset: Math.floor(Date.now() / 1000) + 300 }],
    },
    { id: '2222222222222222', status: '未登录', periods: [{ minutes: 10080 }] },
  ],
  limits: {
    codex: {
      primary: { window_minutes: 300, used_percent: 35, resets_at: Math.floor(Date.now() / 1000) + 300 },
    },
  },
  updated: new Date().toISOString(),
})
async function browser(executablePath) {
  const ctx = await chromium.launchPersistentContext('', {
    executablePath,
    headless: true,
    args: [
      '--disable-extensions-except=' + ext,
      '--load-extension=' + ext,
      '--disable-background-networking',
    ],
  })
  contexts.push(ctx)
  const worker = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker', { timeout: 8000 }))
  const page = await ctx.newPage()
  page.setDefaultTimeout(6000)
  await page.goto(worker.url().replace('background.js', 'dashboard.html'))
  const sync = () =>
    page.evaluate(async () => (await chrome.runtime.sendMessage({ type: 'sync' })).value)
  const write = async (id, tokens) =>
    worker.evaluate(
      ({ id, tokens, date }) =>
        chrome.storage.local.set({
          ['msg:' + id]: { id, tokens, day: date, role: 'user', chat: 'abc', dated: true },
          revision: crypto.randomUUID(),
        }),
      { id, tokens, date },
    )
  return { sync, write, page, worker }
}
async function run() {
  let server
  try {
    // Keep tests away from the user's running bridge, including the offline phase.
    const probe = require('node:net').createServer()
    await new Promise((r) => probe.listen(0, '127.0.0.1', r))
    const port = probe.address().port
    await new Promise((r) => probe.close(r))
    const script = path.join(ext, 'sync.js')
    fs.writeFileSync(
      script,
      fs.readFileSync(script, 'utf8').replace('127.0.0.1:47391', '127.0.0.1:' + port),
    )
    const edge = process.env.EDGE_EXE || (process.platform === 'win32' &&
      path.join(process.env['ProgramFiles(x86)'], 'Microsoft/Edge/Application/msedge.exe'))
    if (!edge) throw Error('Set EDGE_EXE to the Microsoft Edge executable')
    const a = await browser(process.env.BROWSER_EXE || chromium.executablePath()),
      b = await browser(edge)
    await a.worker.evaluate(
      (date) =>
        chrome.storage.local.set({
          'msg:common': { id: 'common', tokens: 12, day: date, role: 'user', chat: 'abc', dated: true },
        }),
      date,
    )
    await b.write('common', 12)
    await b.write('extra', 17)
    const owner = '1111111111111111'
    for (const x of [a, b])
      await x.worker.evaluate((owner) => chrome.storage.local.set({ 'owner:abc': owner }), owner)
    assert.match(await a.sync(), /离线/)
    server = makeBridge(root, report)
    await new Promise((resolve, reject) =>
      server.once('error', reject).listen(port, '127.0.0.1', resolve),
    )
    for (const x of [a, b, a]) assert.equal(await x.sync(), '已同步')
    for (const x of [a, b]) {
      await x.page.locator('#accountFilter').selectOption(owner)
      const info = await x.page.locator('#accountQuota p').allTextContents()
      assert.match(info[0], /plus.*65%/)
      assert.match(info[1], /未登录.*每周 未知/)
      assert.ok(!info[1].includes('65%'))
      await x.page.locator('#linked').getByText('986', { exact: true }).waitFor()
      await x.page.locator('#linked').getByText('65%', { exact: true }).waitFor()
      for (const [source, total] of [
        ['Chrome', 12],
        ['Edge', 29],
        ['ChatGPT', 29],
        ['Codex', 957],
      ]) {
        await x.page.locator('#linked select').selectOption({ label: source })
        assert.equal(await x.page.locator('#linked strong').first().textContent(), String(total))
      }
    }
    const store = require('../plugins/codex-insight/server.cjs').openStore(root)
    const snapshot = store.read()
    store.close()
    assert.equal(snapshot.byAccount['1111111111111111'].ChatGPT[date].sent, 2)
    const page = await contexts[0].newPage()
    const dashboard = handle({
      method: 'resources/read',
      params: { uri: 'ui://usage/dashboard.html' },
    }).contents[0].text
    const html = dashboard.split('<!-- host bridge -->')[0]
    // Exercise the dashboard in an iframe with a local mock MCP host.
    await page.setContent('<iframe style="width:820px;height:600px"></iframe>')
    await page.evaluate((src) => {
      window.actions = []
      const panel = document.querySelector('iframe')
      window.onmessage = ({ data, source }) => {
        if (source !== panel.contentWindow || !data.id) return
        const { method, params, id } = data
        const info = { version: '3.2.2', mode: 'notify', available: '9.0.0', message: 'test' }
        if (params.name === 'insight_updates') window.actions.push(params.arguments)
        const result = method === 'ui/initialize' ? { hostContext: {} } :
          { structuredContent: params.name === 'usage_report' ? { update: info } : info }
        source.postMessage({ id, result }, '*')
      }
      panel.srcdoc = src
    }, dashboard)
    const frame = page.frameLocator('iframe')
    const choice = frame.locator('#updateMode')
    await choice.waitFor({ timeout: 6000 })
    await choice.selectOption('auto')
    await frame.locator('#cancelUpdate').click()
    assert.equal(await choice.inputValue(), 'notify')
    assert.deepEqual(await page.evaluate(() => window.actions), [])
    await choice.selectOption('auto')
    await frame.locator('#acceptUpdate').click()
    await frame.locator('#installUpdate').click()
    await frame.locator('#acceptUpdate').click()
    await page.waitForFunction(() => window.actions.length === 2, null, { timeout: 5000 })
    assert.deepEqual(await page.evaluate(() => window.actions),
      [{ action: 'enable' }, { action: 'install', version: '9.0.0' }])
    const data = require('../plugins/codex-insight/server.cjs').report(tmp)
    await page.setContent(html)
    const view = { ...data, accounts: report().accounts, sync: snapshot }
    await page.evaluate((d) => render(d), { ...view, syncIssue: 'storage', quotaStatus: 'saveFailed' })
    await page.locator('#accountFilter').selectOption(owner)
    assert.match(await page.locator('#status').innerText(), /同步存储不可用/)
    assert.match(await page.locator('#quotaNote').innerText(), /上次快照/)
    await page.evaluate((d) => render(d), view)
    assert.doesNotMatch(await page.locator('#status').innerText(), /同步存储不可用/)
    assert.equal(await page.locator('#quotaNote').textContent(), '')
    await page.locator('#accountFilter').selectOption(owner)
    assert.match(await page.locator('#accountQuota').innerText(), /未登录/)
    await page.locator('#linked').getByText('29', { exact: true }).first().waitFor({ timeout: 4000 })
    const manage = await contexts[1].newPage()
    await manage.goto(b.worker.url().replace('background.js', 'manage.html'))
    await manage.locator('#unbind').click()
    await manage.locator('#bound').getByText('未归属').waitFor({ timeout: 4000 })
    await manage.locator('#owner').fill('2222222222222222')
    await manage.locator('#bind').click()
    await manage.locator('#bound').getByText('2222222222222222').waitFor({ timeout: 4000 })
    await b.sync()
    await a.sync()
    const isolated = await a.worker.evaluate(
      async () => (await chrome.storage.local.get('snapshot')).snapshot.byAccount,
    )
    assert.equal(isolated[owner].ChatGPT[date].input, 12)
    assert.equal(isolated['2222222222222222'].ChatGPT[date].input, 29)
    await manage.locator('#toggleSync').click()
    await manage.getByText('恢复同步', { exact: true }).waitFor({ timeout: 5000 })
    assert.equal(await b.sync(), '已暂停同步')
    await manage.locator('#toggleSync').click()
    await manage.getByText('暂停同步', { exact: true }).waitFor({ timeout: 5000 })
    await b.sync()
    manage.on('dialog', (d) => d.accept())
    await manage.locator('#clear').click()
    await manage.getByText(/统计已清空/).waitFor({ timeout: 5000 })
    await b.sync()
    await a.sync()
    assert.equal(
      await a.worker.evaluate(
        async (date) =>
          (await chrome.storage.local.get('snapshot')).snapshot.byAccount['1111111111111111'].ChatGPT[
            date
          ].input,
        date,
      ),
      12,
    )
    console.log(
      'Chrome + Edge + desktop: migration, offline retry, merged metrics, filters, quota, pause and clear passed',
    )
  } finally {
    await Promise.all(contexts.map((c) => c.close()))
    if (server) await new Promise((r) => server.close(r))
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
