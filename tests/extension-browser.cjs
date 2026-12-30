// Optional Playwright integration test. All ChatGPT responses are local fixtures.
const { chromium } = require('playwright')
const path = require('node:path')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const ext = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'insight-fixture-'))
process.on('exit', () => fs.rmSync(ext, { recursive: true, force: true }))
fs.cpSync(path.resolve(__dirname, '../extension'), ext, {
  recursive: true,
  filter: (file) => path.basename(file) !== 'pair.json',
})
async function run() {
  const context = await chromium.launchPersistentContext('', {
    ...(process.env.BROWSER_EXE ? { executablePath: process.env.BROWSER_EXE } : { channel: 'chromium' }),
    headless: true,
    args: [
      '--disable-extensions-except=' + ext,
      '--load-extension=' + ext,
      '--disable-background-networking',
    ],
  })
  try {
    const worker =
      context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker', { timeout: 6500 }))
    const root =
      new URL(worker.url()).origin === 'null'
        ? worker.url().split('/background')[0]
        : new URL(worker.url()).origin
    console.log(worker.url())
    const page = await context.newPage()
    page.setDefaultTimeout(5000)
    page.on('pageerror', (e) => console.log('page error', e.message))
    await context.route('https://chatgpt.com/**', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<aside><nav style="width:230px"><div style="height:60px"><div data-slot="sidebar-header" style="position:fixed;inset:0 0 auto;height:60px;z-index:2"></div></div><div><nav><a href="/images">Images</a></nav></div></nav></aside><main><div data-message-author-role="user" data-message-id="u">PRIVATE_TEXT</div><div data-message-author-role="assistant" data-message-model-slug="gpt-demo" data-message-id="a">Hello</div></main>',
      }),
    )
    await page.goto('https://chatgpt.com/c/demo')
    await page.waitForTimeout(800)
    await page.mouse.click(65, 86)
    await page.waitForTimeout(550)
    console.log(page.frames().map((f) => f.url()))
    const dash = page.frames().find((f) => f.url().endsWith('dashboard.html'))
    assert.ok(dash)
    await dash.getByText('gpt-demo').waitFor()
    const data = () => worker.evaluate(() => chrome.storage.local.get(null))
    assert.ok(!JSON.stringify(await data()).includes('PRIVATE_TEXT'))
    await page
      .locator('main div')
      .last()
      .evaluate((el) => (el.textContent = 'a'.repeat(100)))
    await page.waitForTimeout(950)
    assert.equal((await data())['msg:a'].tokens, 25)
    assert.equal(Object.keys(await data()).filter((k) => k.startsWith('msg:')).length, 2)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(350)
    if (page.frames().some((f) => f.url().endsWith('dashboard.html'))) await page.mouse.click(1118, 76)
    await page.waitForTimeout(250)
    await page.mouse.click(65, 86)
    await page.waitForTimeout(500)
    const next = context.waitForEvent('page', { timeout: 5000 })
    await page
      .frames()
      .find((f) => f.url().endsWith('dashboard.html'))
      .locator('#manage')
      .click()
    const admin = await next
    await admin.waitForLoadState()
    assert.ok(admin.url().includes('manage.html'))
    const file = {
      name: 'conversations.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify([
          {
            id: 'demo',
            current_node: 'a',
            mapping: {
              a: {
                message: {
                  id: 'a',
                  create_time: 1700000000,
                  author: { role: 'assistant' },
                  content: { content_type: 'text', parts: ['Imported'] },
                  metadata: { model_slug: 'test-model' },
                },
              },
            },
          },
        ]),
      ),
    }
    await admin.locator('#files').setInputFiles(file)
    await admin.getByText(/完成，新增或校正 1/).waitFor({ timeout: 4500 })
    await admin.locator('#files').setInputFiles(file)
    await admin.getByText(/完成，新增或校正 0/).waitFor({ timeout: 4500 })
    assert.equal((await data())['msg:a'].source, 'import')
    await admin.locator('#pause').click()
    await admin.getByText('恢复记录', { exact: true }).waitFor({ timeout: 3000 })
    admin.on('dialog', (d) => d.accept())
    await admin.locator('#clear').click()
    await admin.getByText(/统计已清空/).waitFor({ timeout: 3000 })
    assert.deepEqual(await data(), { paused: true })
    await page.goto(root + '/dashboard.html')
    for (const [width, colorScheme] of [
      [360, 'dark'],
      [1024, 'light'],
    ]) {
      await page.setViewportSize({ width, height: 800 })
      await page.emulateMedia({ colorScheme })
      await page.waitForSelector('#cards strong')
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    }
    if (process.env.SAVE_PREVIEW) {
      await worker.evaluate(async () => {
        const mock = {}
        for (let i = 0; i < 365; i++) {
          if (i > 6 && i % 7 < 2) continue
          const date = new Date()
          date.setDate(date.getDate() - i)
          const day = [
            date.getFullYear(),
            String(date.getMonth() + 1).padStart(2, '0'),
            String(date.getDate()).padStart(2, '0'),
          ].join('-')
          mock['active:' + day] = 1800 + i * 100
          const size = i < 7 ? [24, 42, 15, 31, 21, 34, 13][i] : 1 + ((i * i + 13 * i) % 35)
          for (let j = 0; j < size * 2; j++) {
            mock['msg:' + i + '-' + j] = {
              day,
              dated: true,
              chat: i + '-' + Math.floor(j / 12),
              role: j % 2 ? 'assistant' : 'user',
              tokens: j % 2 ? 540 : 92,
              model: ['gpt-4o', 'gpt-5', 'gpt-5-mini', 'gpt-5', 'gpt-5', 'gpt-4o', '未标注'][j % 7],
            }
          }
        }
        await chrome.storage.local.set({ ...mock, paused: false })
      })
      await page.getByText('gpt-4o', { exact: true }).waitFor()
      await page.screenshot({ path: 'docs/extension.png', fullPage: true })
    }
    console.log('Browser checks passed')
  } finally {
    await context.close()
  }
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
