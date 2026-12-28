// Only explicitly named Codex homes are queried. No log or auth-file discovery.
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  crypto = require('node:crypto')
const {
  checkAccounts,
  saveAccounts,
  readAccounts,
  accountWindows,
  publicAccount,
  acceptSnapshot,
} = require('../plugins/codex-insight/server.cjs')
const root = process.env.CODEX_HOME || path.join(os.homedir(), '.codex')
const file = path.join(root, 'insight-accounts.json')
const [command, id, session] = process.argv.slice(2)
async function main() {
  const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null
  const config = readAccounts(root)
  const entry = config.entries.find((a) => a.id === id)
  if (command === 'list') return console.log(config.entries.map((a) => publicAccount(a)))
  if (command === 'new') {
    config.entries.push({ id: crypto.randomBytes(8).toString('hex') })
  } else if (command === 'add') {
    if (!id || !path.isAbsolute(id) || !fs.statSync(id).isDirectory())
      throw Error('需要已有配置的绝对目录')
    const home = fs.realpathSync(id)
    config.salt ??= crypto.randomBytes(32).toString('hex')
    const r = await query(home, config.salt)
    if (!r.pin || r.status !== '有效') throw Error('无法核实该配置的身份和额度，请先自行确认 CLI 授权')
    if (config.entries.some((a) => a.home === home))
      throw Error('该配置已登记，请勿在同一目录复用多个身份')
    config.entries.push(
      acceptSnapshot({ id: crypto.randomBytes(8).toString('hex'), home, pin: r.pin }, r),
    )
  } else if (command === 'refresh') {
    if (id && !entry) throw Error('未知账号')
    await checkAccounts(root, id)
    return console.log(readAccounts(root).entries.map((a) => publicAccount(a)))
  } else if (command === 'bind' && entry && /^[a-zA-Z0-9_-]{1,128}$/.test(session || '') && session) {
    if (Object.hasOwn(config.bindings, session) && config.bindings[session] !== id)
      throw Error('请先解除原绑定')
    config.bindings[session] = id
  } else if (command === 'unbind' && Object.hasOwn(config.bindings, id)) delete config.bindings[id]
  else
    throw Error(
      'accounts: add <绝对目录> | refresh [匿名编号] | list | bind <匿名编号> <session-id> | unbind <session-id>',
    )
  saveAccounts(root, config, before)
  console.log(config.entries.map((a) => publicAccount(a)))
}
async function query(home, salt) {
  if (!fs.existsSync(home)) return { status: '无法核实' }
  return accountWindows(home, (email) =>
    crypto.createHmac('sha256', salt).update(email).digest('hex'),
  ).catch(() => ({ status: '无法核实' }))
}
main().catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})
