// Maintainer-only, local signing. No private material in arguments, logs or CI.
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { spawnSync } = require('node:child_process')
const root = path.resolve(__dirname, '..')
const pin = path.join(root, 'plugins/codex-insight/release-key.json')
if (process.platform !== 'win32' || process.env.CI) throw Error('Use the local Windows signing account')
const dir = path.resolve(process.env.LOCALAPPDATA, 'CodexInsightSigning')
const secret = path.join(dir, 'release.dpapi')
function protect(bytes, operation) {
  const ps = path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe')
  const script = [
    "$ErrorActionPreference='Stop'",
    'Add-Type -AssemblyName System.Security',
    '$stream=New-Object System.IO.MemoryStream',
    '[Console]::OpenStandardInput().CopyTo($stream)',
    '$data=[Security.Cryptography.ProtectedData]::' + operation +
      '($stream.ToArray(),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)',
    '[Console]::OpenStandardOutput().Write($data,0,$data.Length)',
  ].join(';')
  const r = spawnSync(ps, ['-NoProfile', '-NonInteractive', '-Command', script],
    { input: bytes, windowsHide: true, timeout: 15000 })
  if (r.status !== 0 || !r.stdout.length) throw Error('Windows DPAPI unavailable')
  return r.stdout
}
function publicKey(key) {
  return crypto.createPublicKey(key).export({ type: 'spki', format: 'pem' })
}
function init() {
  if (fs.existsSync(pin) || fs.existsSync(secret)) throw Error('Refusing to replace an existing key')
  fs.mkdirSync(dir, { recursive: true })
  if (!path.relative(root, fs.realpathSync(dir)).startsWith('..') &&
      !path.isAbsolute(path.relative(root, fs.realpathSync(dir)))) throw Error('Key must be outside checkout')
  const { privateKey } = crypto.generateKeyPairSync('ed25519')
  const der = privateKey.export({ type: 'pkcs8', format: 'der' })
  const encrypted = protect(der, 'Protect')
  der.fill(0)
  fs.writeFileSync(secret, encrypted, { flag: 'wx', mode: 0o600 })
  fs.writeFileSync(pin, JSON.stringify(publicKey(privateKey)) + '\n', { flag: 'wx' })
  console.log('Created local DPAPI key:', secret)
}
function sign(archive) {
  const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error('Invalid version')
  const base = path.join(root, 'dist', 'codex-insight-runtime-' + version)
  const bundle = JSON.parse(fs.readFileSync(base + '.unsigned.json', 'utf8'))
  const files = {}
  for (const file of ['server.cjs', 'dashboard.html'])
    files[file] = fs.readFileSync(path.join(root, 'plugins/codex-insight', file), 'utf8')
  const payload = JSON.stringify({ version, format: 2, files })
  if (JSON.stringify(bundle) !== payload) throw Error('Build does not match source')
  const pinned = JSON.parse(fs.readFileSync(pin, 'utf8'))
  const der = protect(fs.readFileSync(secret), 'Unprotect')
  const key = crypto.createPrivateKey({ key: der, type: 'pkcs8', format: 'der' })
  der.fill(0)
  if (key.asymmetricKeyType !== 'ed25519' || publicKey(key) !== pinned)
    throw Error('Wrong signing key')
  const zip = path.join(root, 'dist', 'codex-insight-' + version + '.zip')
  const bytes = archive ? fs.readFileSync(zip) : Buffer.from(payload)
  const signature = crypto.sign(null, bytes, key)
  if (!crypto.verify(null, bytes, pinned, signature)) throw Error('Signature verification failed')
  if (archive) {
    fs.writeFileSync(zip + '.sig', signature)
    console.log('Signed and verified', path.basename(zip))
    return
  }
  fs.writeFileSync(base + '.json', JSON.stringify({ ...bundle, signature: signature.toString('base64') }))
  console.log('Signed and verified', path.basename(base) + '.json')
}
if (process.argv[2] === 'init') init()
else if (process.argv[2] === 'runtime') sign()
else if (process.argv[2] === 'archive') sign(true)
else throw Error('Expected init, runtime or archive')
