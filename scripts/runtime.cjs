const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '..')
const plugin = path.join(root, 'plugins/codex-insight')
const { files, verify, digest } = require(path.join(plugin, 'launcher.cjs'))
const { version } = require('../package.json')
verify(plugin, version)
const bundle = {
  version,
  format: 2,
  files: Object.fromEntries(files.map((f) => [f, fs.readFileSync(path.join(plugin, f), 'utf8')])),
}
const out = path.join(root, 'dist', 'codex-insight-runtime-' + version + '.unsigned.json')
fs.mkdirSync(path.dirname(out), { recursive: true })
const bytes = JSON.stringify(bundle)
fs.writeFileSync(out, bytes)
console.log(path.basename(out), digest(bytes))
