// Only the extension service worker reads pair.json. It is not a web-accessible resource.
const Sync = (() => {
  const utf = new TextEncoder()
  async function exchange(key, request) {
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const bytes = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: utf.encode('insight/request') },
      key,
      utf.encode(JSON.stringify({ ...request, at: Date.now() })),
    )
    const response = await fetch('http://127.0.0.1:47391/v2/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      signal: AbortSignal.timeout(25000),
      body: new Blob([iv, bytes]),
    })
    if (!response.ok) throw Error('pair')
    const packet = new Uint8Array(await response.arrayBuffer())
    const plain = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: packet.slice(0, 12),
        additionalData: new Uint8Array([...utf.encode('insight/response'), ...iv]),
      },
      key,
      packet.slice(12),
    )
    return JSON.parse(new TextDecoder().decode(plain))
  }
  let running
  async function update() {
    const db = chrome.storage.local
    let secret
    try {
      secret = (await (await fetch(chrome.runtime.getURL('pair.json'))).json()).key
    } catch {
      return '未配对'
    }
    try {
      const key = await crypto.subtle.importKey(
        'raw',
        Uint8Array.from(atob(secret), (x) => x.charCodeAt(0)),
        'AES-GCM',
        false,
        ['encrypt', 'decrypt'],
      )
      const state = await db.get(['profile', 'revision', 'syncOff'])
      if (state.syncOff) return '已暂停同步'
      const id = state.profile || crypto.randomUUID(),
        revision = state.revision || crypto.randomUUID()
      if (!state.profile) await db.set({ profile: id })
      if (!state.revision) await db.set({ revision })
      const browser = /Edg\//.test(navigator.userAgent) ? 'Edge' : 'Chrome'
      const request = { id, revision, browser }
      let result = await exchange(key, request)
      if (result.resend) {
        const data = await db.get(null)
        if (data.syncOff || data.revision !== revision) return '记录已变化，等待重试'
        const rows = Object.entries(data)
          .filter(([k]) => k.startsWith('msg:'))
          .map(([, r]) => {
            const { id, day, role, tokens, dated, source } = r
            return { id, day, role, tokens, dated, source, owner: data['owner:' + r.chat] }
          })
        result = await exchange(key, { ...request, rows })
      }
      const latest = await db.get(['profile', 'revision', 'syncOff'])
      if (latest.profile === id && latest.revision === revision && !latest.syncOff)
        await db.set({ snapshot: result, synced: Date.now(), syncState: '已同步' })
      return '已同步'
    } catch (e) {
      const status = e.message === 'pair' ? '配对失败，请重新配对' : '离线 · 自动重试'
      await db.set({ syncState: status })
      return status
    }
  }
  function run() {
    if (!running) running = update().finally(() => (running = undefined))
    return running
  }
  function start() {
    chrome.alarms.create('insight-sync', { periodInMinutes: 1 })
    run()
  }
  return { start, run }
})()
chrome.runtime.onInstalled.addListener(Sync.start)
chrome.runtime.onStartup.addListener(Sync.start)
chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === 'insight-sync') Sync.run()
})
