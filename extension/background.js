importScripts('metrics.js')
importScripts('sync.js')
const db = chrome.storage.local
chrome.action.onClicked.addListener(() =>
  chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html') }),
)
let queue = Promise.resolve()
async function handle(msg, sender) {
  const admin = sender.url === chrome.runtime.getURL('manage.html')
  if (admin && msg.type === 'toggleSync') {
    await db.set({ syncOff: msg.off })
    if (!msg.off) void Sync.run()
    return
  }
  if ((admin || sender.url === chrome.runtime.getURL('dashboard.html')) && msg.type === 'sync')
    return Sync.run()
  if (msg.type === 'manage' && sender.url === chrome.runtime.getURL('dashboard.html'))
    return chrome.runtime.openOptionsPage()
  if (admin && msg.type === 'clear') {
    const { profile, syncOff } = await db.get(['profile', 'syncOff'])
    await db.set({ paused: true })
    const keys = Object.keys(await db.get(null)).filter(
      (k) => !['profile', 'syncOff', 'paused'].includes(k),
    )
    await db.remove(keys)
    if (profile) {
      await db.set({ revision: crypto.randomUUID() })
      if (!syncOff) void Sync.run()
    }
    return
  }
  if (admin && msg.type === 'pause') return db.set({ paused: msg.value })
  const importing = admin && msg.type === 'import'
  if (!importing && (await db.get('paused')).paused) return
  if (msg.type === 'active') {
    const key = 'active:' + Insight.day(new Date())
    const old = await db.get([key, 'lastActive'])
    const now = Date.now()
    if (now - (old.lastActive || 0) >= 9500)
      await db.set({ [key]: (old[key] || 0) + 10, lastActive: now })
    return
  }
  if (msg.type !== 'rows' && !importing) return
  const keys = msg.rows.map((r) => 'msg:' + r.id)
  const before = await db.get(keys),
    patch = {}
  msg.rows.forEach((row, i) => {
    const key = keys[i]
    const next = Insight.merge(patch[key] || before[key], row, importing ? 'import' : 'live')
    if (Object.keys(next).some((field) => next[field] !== before[key]?.[field])) patch[key] = next
  })
  if (Object.keys(patch).length) await db.set({ ...patch, revision: crypto.randomUUID() })
  return Object.keys(patch).length
}
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  queue = queue
    .then(() => handle(msg, sender))
    .then(
      (value) => reply({ value }),
      (e) => reply({ error: e.message }),
    )
  return true
})
