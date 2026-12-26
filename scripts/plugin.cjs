// Register this checkout as a dedicated local marketplace.
const { spawnSync } = require('node:child_process')
const root = require('node:path').resolve(__dirname, '..')
const name = 'codex-insight',
  id = name + '@' + name
function plugin(...args) {
  const child = spawnSync('codex', ['plugin', ...args], {
    cwd: root,
    stdio: 'inherit',
    windowsHide: true,
  })
  if (child.error)
    console.error('Codex CLI unavailable. Check that codex is on PATH.', child.error.message)
  if (child.status !== 0) process.exit(child.status ?? 1)
}
switch (process.argv[2]) {
  case 'install':
  case 'update':
    plugin('marketplace', 'add', root)
    plugin('add', id)
    break
  case 'remove':
    plugin('remove', id)
    plugin('marketplace', 'remove', name)
    break
  default:
    console.error('node scripts/plugin.cjs install | update | remove')
    process.exit(2)
}
console.log('Restart the Codex desktop app to reload plugins.')
