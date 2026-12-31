// Stable MCP launcher. Updates never modify Codex configuration or the registered plugin.
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const crypto = require('node:crypto')
const { spawnSync, execFile } = require('node:child_process')
const runFile = require('node:util').promisify(execFile)
const readline = require('node:readline')
const bundled = require('./.codex-plugin/plugin.json').version
const repo = '2506404058/codex-insight'
const api = 'https://api.github.com/repos/' + repo + '/releases/latest'
const DAY = 86400000
const files = ['server.cjs', 'dashboard.html']
// Let gh manage authentication. Never extract or forward a token to asset hosts.
async function cliRelease() {
  const standard = path.join(
    process.env.ProgramFiles || 'C:\\Program Files',
    'GitHub CLI',
    'gh.exe',
  )
  const command = process.platform === 'win32' && fs.existsSync(standard) ? standard : 'gh'
  const { stdout } = await runFile(
    command,
    ['api', '--hostname', 'github.com', 'repos/' + repo + '/releases/latest'],
    {
      cwd: os.homedir(),
      timeout: 15000,
      maxBuffer: 4 * 1024 * 1024,
      windowsHide: true,
      env: { ...process.env, GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1' },
    },
  )
  return stdout
}
const valid = (v) =>
  typeof v === 'string' && /^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/.test(v)
function newer(a, b) {
  if (!valid(a) || !valid(b)) return false
  const x = a.split('.'),
    y = b.split('.')
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return Number(x[i]) > Number(y[i])
  return false
}
function digest(body) {
  return 'sha256:' + crypto.createHash('sha256').update(body).digest('hex')
}
async function download(url) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(15000),
    headers: { 'User-Agent': 'codex-insight-updater' },
  })
  if (!response.ok) {
    const error = Error('GitHub HTTP ' + response.status)
    if (
      url === api &&
      (response.status === 429 ||
        (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0'))
    ) {
      error.code = 'GITHUB_RATE_LIMIT'
      error.resetAt = Number(response.headers.get('x-ratelimit-reset')) * 1000
    }
    throw error
  }
  const host = new URL(response.url)
  if (
    host.protocol !== 'https:' ||
    ![
      'api.github.com',
      'github.com',
      'release-assets.githubusercontent.com',
      'objects.githubusercontent.com',
    ].includes(host.hostname)
  )
    throw Error('Unexpected origin')
  const chunks = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.length
    if (size > 4 * 1024 * 1024) throw Error('Asset too large')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}
function atomic(file, content) {
  const tmp = file + '.' + crypto.randomUUID() + '.tmp'
  fs.writeFileSync(tmp, content, { flag: 'wx', mode: 0o600 })
  fs.renameSync(tmp, file)
}
function verify(dir, version) {
  const entry = path.join(dir, 'server.cjs')
  const script = `
 const m=require(process.argv[1])
 const assert=require('node:assert/strict')
 assert.equal(m.handle({method:'initialize',params:{}}).serverInfo.version,process.argv[2])
 const t=m.handle({method:'tools/list'}).tools[0]
 assert.deepEqual(t._meta.ui.visibility,['app'])
 assert.equal(t.name,'usage_report')
 assert.equal(t._meta['openai/ui'].entrypoints[0].type,'global')
 const page=m.handle({method:'resources/read',params:{uri:t._meta.ui.resourceUri}}).contents[0].text
 assert(page.includes('ui/initialize')&&page.includes('checkUpdate'))
 for(const part of page.split('<script>').slice(1))new Function(part.split('</script>')[0])
 assert.equal(m.report(process.argv[1]+'.empty').trend.length,7)
 `
  const r = spawnSync(process.execPath, ['-e', script, entry, version], {
    windowsHide: true,
    timeout: 8000,
    stdio: 'ignore',
  })
  if (r.status !== 0) throw Error('Self-test failed')
}
// Only these exact bytes can become executable. Reconstruct the signed payload
// from the installed files on restart, before self-test or require().
const pinned = require('./release-key.json')
function authenticate(bundle, version, key = pinned) {
  if (bundle.format !== 2 || bundle.version !== version ||
      !files.every((f) => typeof bundle.files?.[f] === 'string') ||
      typeof bundle.signature !== 'string' || !/^[A-Za-z0-9+/]{86}==$/.test(bundle.signature))
    throw Error('Unsigned or invalid package')
  const content = Object.fromEntries(files.map((f) => [f, bundle.files[f]]))
  const payload = Buffer.from(JSON.stringify({ version, format: 2, files: content }))
  const signature = Buffer.from(bundle.signature, 'base64')
  if (signature.toString('base64') !== bundle.signature ||
      !crypto.verify(null, payload, key, signature)) throw Error('Invalid signature')
}
function verifyInstalled(folder, version, key) {
  const content = Object.fromEntries(files.map(f => [f, fs.readFileSync(path.join(folder, f), 'utf8')]))
  const signature = fs.readFileSync(path.join(folder, 'signature.txt'), 'utf8')
  authenticate({ version, format: 2, files: content, signature }, version, key)
  verify(folder, version)
}
// Never inherit an old launcher's implicit consent. Preserve an explicit opt-out.
function mode(s) {
  if (['auto', 'notify', 'off'].includes(s.signedMode)) return s.signedMode
  return s.enabled === false ? 'off' : 'notify'
}
function updater({
  root = path.join(
    process.env.CODEX_HOME || path.join(os.homedir(), '.codex'),
    'codex-insight-updates',
  ),
  publicKey = pinned,
  get = download,
  getCliRelease = cliRelease,
  now = Date.now,
} = {}) {
  const stateFile = path.join(root, 'state.json'),
    lock = path.join(root, 'update.lock')
  function read() {
    try {
      return JSON.parse(fs.readFileSync(stateFile, 'utf8')) || {}
    } catch {
      return {}
    }
  }
  const save = (s) => atomic(stateFile, JSON.stringify(s))
  const dirFor = (v) => (v === bundled ? __dirname : path.join(root, 'v' + v))
  let current = bundled,
    service = require('./server.cjs'),
    busy = false,
    warning = ''
  function activate(version) {
    if (!newer(version, bundled)) return
    const folder = dirFor(version)
    verifyInstalled(folder, version, publicKey)
    service = require(path.join(folder, 'server.cjs'))
    current = version
  }
  function restore(s) {
    try {
      activate(s.active)
    } catch {
      try {
        if (newer(s.active, s.previous)) activate(s.previous)
      } catch {
        /* use bundled */
      }
      warning = '新版启动失败，已回退至 v' + current
      try {
        save({ ...s, active: current, message: warning })
      } catch {}
    }
  }
  restore(read())
  function status() {
    const s = read()
    return {
      version: current,
      launcherVersion: bundled,
      channel: s.channel || null,
      checking: busy,
      checked: s.checked || null,
      enabled: mode(s) === 'auto',
      mode: mode(s),
      available: newer(s.available, current) ? s.available : null,
      message: busy ? '正在检查 GitHub 正式版…' : warning || s.message || '等待首次检查',
    }
  }
  function setMode(value) {
    if (!['off', 'notify', 'auto'].includes(value)) throw Error('Bad preference')
    fs.mkdirSync(root, { recursive: true, mode: 0o700 })
    save({ ...read(), signedMode: value, enabled: false })
    return status()
  }
  function toggle(enabled) {
    if (typeof enabled !== 'boolean') throw Error('Bad preference')
    return setMode(enabled ? 'auto' : 'off')
  }
  async function check(manual = false, requested = null) {
    if (requested !== null && (!manual || !newer(requested, current) || requested !== read().available))
      throw Error('Check the release first')
    if (busy) return status()
    let owned = false
    let channel = 'GitHub CLI'
    const due = (s) => manual || (mode(s) !== 'off' && (!s.checked || now() - s.checked >= DAY))
    const latest = read()
    if (newer(latest.active, current)) restore(latest)
    if (!due(latest)) return status()
    busy = true
    warning = ''
    try {
      fs.mkdirSync(root, { recursive: true, mode: 0o700 })
      if (fs.existsSync(lock)) {
        const owner = Number(fs.readFileSync(lock, 'utf8'))
        let expired = now() - fs.statSync(lock).mtimeMs > 300000
        if (Number.isSafeInteger(owner) && owner > 0) {
          try {
            process.kill(owner, 0) // Probe only. An interrupted host can leave a lock behind.
          } catch (error) {
            if (error.code === 'ESRCH') expired = true
          }
        }
        if (expired) fs.unlinkSync(lock)
      }
      try {
        fs.writeFileSync(lock, String(process.pid), { flag: 'wx' })
        owned = true
      } catch (e) {
        if (e.code === 'EEXIST') {
          warning = '其他窗口正在检查更新'
          return
        }
        throw e
      }
      const s = read()
      if (!due(s)) return

      // gh handles its own login and exits non-interactively when no credentials exist.
      // Only the fixed metadata request may use gh. Public assets always use download().
      let raw
      try {
        raw = await getCliRelease()
        channel = 'GitHub CLI'
      } catch (error) {
        // Do not retry a request rejected for permissions or rate limiting as a guest.
        if (/HTTP (403|429)\b/.test(error?.stderr || '')) throw error
        channel = '匿名'
        raw = await get(api)
      }
      const release = JSON.parse(raw)
      const finish = (message, available = null) =>
        save({ ...read(), checked: now(), message, channel, available })
      const v = release.tag_name?.slice(1)
      if (
        release.draft !== false ||
        release.prerelease !== false ||
        !release.published_at ||
        !valid(v) ||
        release.tag_name !== 'v' + v
      ) {
        finish('未发现可用正式版')
        return
      }
      if (!newer(v, current)) {
        finish('当前已是最新正式版')
        return
      }
      const name = 'codex-insight-runtime-' + v + '.json'
      const asset = release.assets?.find((a) => a.name === name)
      const url = 'https://github.com/' + repo + '/releases/download/v' + v + '/' + name
      if (
        !asset ||
        asset.browser_download_url !== url ||
        !/^sha256:[a-f0-9]{64}$/.test(asset.digest)
      ) {
        finish('v' + v + ' 缺少可验证的更新包，请查看发布页')
        return
      }
      // A manual check never installs. One-time approval is bound to the displayed version.
      if (manual ? requested !== v : mode(read()) !== 'auto') {
        finish('发现 v' + v + '，可确认安装', v)
        return
      }
      const bytes = await get(url)
      if (digest(bytes) !== asset.digest) throw Error('Checksum mismatch')
      const bundle = JSON.parse(bytes)
      authenticate(bundle, v, publicKey)
      if (!manual && mode(read()) !== 'auto') return
      const stage = fs.mkdtempSync(path.join(root, '.stage-'))
      try {
        for (const file of files)
          fs.writeFileSync(path.join(stage, file), bundle.files[file], { flag: 'wx' })
        fs.writeFileSync(path.join(stage, 'signature.txt'), bundle.signature, { flag: 'wx' })
        verifyInstalled(stage, v, publicKey)
        if (!manual && mode(read()) !== 'auto') return
        // The old directory stays intact. Also keep a separate copy before switching.
        const backup = fs.mkdtempSync(path.join(root, 'backup-' + current + '-'))
        for (const file of files)
          fs.copyFileSync(path.join(dirFor(current), file), path.join(backup, file))
        const target = dirFor(v)
        if (fs.existsSync(target)) fs.renameSync(target, target + '.old-' + crypto.randomUUID())
        fs.renameSync(stage, target)
        const next = require(path.join(target, 'server.cjs'))
        save({
          ...read(),
          previous: current,
          channel,
          active: v,
          available: null,
          checked: now(),
          message: '已安装 v' + v + '，请重新打开插件',
        })
        current = v
        service = next
      } finally {
        if (fs.existsSync(stage)) fs.rmSync(stage, { recursive: true, force: true })
      }
    } catch (e) {
      warning = '更新检查或校验失败，继续使用 v' + current
      if (e.code === 'GITHUB_RATE_LIMIT') {
        const reset = new Date(e.resetAt)
        const when =
          reset.getTime() > now() ? '，预计 ' + reset.toLocaleString('zh-CN') + ' 恢复' : ''
        warning = 'GitHub API 请求已达限额' + when + '。可登录 GitHub CLI 后重新检查'
      }
      if (owned)
        try {
          save({ ...read(), checked: now(), message: warning, channel })
        } catch {}
    } finally {
      if (owned)
        try {
          fs.unlinkSync(lock)
        } catch {}
      busy = false
    }
  }
  return { check, status, toggle, setMode, dispatch: (msg) => service.handle(msg) }
}
function start() {
  const updates = updater()
  const run = () => updates.check().catch(() => {})
  const tick = setInterval(run, 60 * 60 * 1000)
  tick.unref()
  const input = readline.createInterface({ input: process.stdin })
  input.on('line', (line) => {
    let id = null
    try {
      const msg = JSON.parse(line)
      if (msg.method === 'notifications/initialized') run()
      if (msg.id == null) return
      id = msg.id
      let result
      if (msg.method === 'tools/call' && msg.params?.name === 'insight_updates') {
        const { action } = msg.params.arguments || {}
        if (action === 'check') void updates.check(true).catch(() => {})
        if (action === 'install' && valid(msg.params.arguments.version))
          void updates.check(true, msg.params.arguments.version).catch(() => {})
        if (action === 'notify') updates.setMode('notify')
        if (action === 'enable' || action === 'disable') updates.toggle(action === 'enable')
        result = {
          structuredContent: updates.status(),
          content: [{ type: 'text', text: 'Codex Insight' }],
        }
      } else {
        result = updates.dispatch(msg)
        if (msg.method === 'tools/call' && result.structuredContent)
          result.structuredContent.update = updates.status()
      }
      console.log(JSON.stringify({ jsonrpc: '2.0', id, result }))
    } catch {
      console.log(
        JSON.stringify({
          jsonrpc: '2.0',
          id,
          error: { code: -32603, message: '无法完成插件请求' },
        }),
      )
    }
  })
}
module.exports = { start, updater, authenticate, digest, newer, verify, files }
