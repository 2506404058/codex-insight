// Run once for each unpacked extension directory. Never distribute the paired directory.
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  crypto = require('node:crypto')
const root = path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'codex-insight-sync')
const dir = path.resolve(process.argv[2] || 'extension')
const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'))
if (manifest.name !== 'Codex Insight · ChatGPT' || !fs.existsSync(path.join(dir, 'sync.js')))
  throw Error('Select the 3.1 extension folder')
fs.mkdirSync(root, { recursive: true, mode: 0o700 })
const key = path.join(root, 'pair.key')
if (!fs.existsSync(key)) fs.writeFileSync(key, crypto.randomBytes(32), { flag: 'wx', mode: 0o600 })
const buf = fs.readFileSync(key)
if (buf.length !== 32) throw Error('Invalid local pairing key')
fs.writeFileSync(path.join(dir, 'pair.json'), JSON.stringify({ key: buf.toString('base64') }), {
  mode: 0o600,
})
console.log('已配对。请重新加载扩展和桌面插件，勿分享本机 pair.json。')
