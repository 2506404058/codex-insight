;(() => {
  const host = document.createElement('div')
  const shadow = host.attachShadow({ mode: 'closed' })
  shadow.innerHTML =
    '<style>button{color:inherit;background:transparent;cursor:pointer;border:0;border-radius:10px;font:500 14px system-ui;padding:10px;display:flex;align-items:center;gap:10px;width:100%}button:hover{background:#9276ff25}b{background:#252346;color:#c3afff;border-radius:8px;padding:4px 6px}dialog{color-scheme:light dark;background:Canvas;color:CanvasText;width:min(1040px,95vw);height:90vh;border:none;border-radius:18px;padding:0;overflow:hidden;box-shadow:0 20px 90px #0004}dialog::backdrop{background:#15152b66}iframe{width:100%;height:100%;border:0}dialog button{position:absolute;top:10px;right:10px;width:34px;height:34px;font-size:22px;justify-content:center}</style><button title="Codex Insight"><b>▂▆▄▇</b><span>Codex Insight</span></button><dialog><button aria-label="关闭">×</button><iframe title="Codex Insight"></iframe></dialog>'
  const [open, close] = shadow.querySelectorAll('button')
  const dialog = shadow.querySelector('dialog'),
    frame = shadow.querySelector('iframe')
  open.onclick = () => {
    frame.src = chrome.runtime.getURL('dashboard.html')
    dialog.showModal()
  }
  close.onclick = () => dialog.close()
  dialog.onclose = () => frame.removeAttribute('src')
  dialog.onclick = (e) => {
    if (e.target === dialog) dialog.close()
  }
  let last = Date.now(),
    paused = false,
    timer,
    current = '',
    sent = new Map()
  const chatId = () => location.pathname.match(/\/c\/([\w-]+)\/?$/)?.[1]
  function mount() {
    if (dialog.open) return
    const visible = (n) =>
      n.getBoundingClientRect().width > 160 &&
      n.getBoundingClientRect().right > 100 &&
      n.getBoundingClientRect().left < 100
    const nav = [
      ...document.querySelectorAll('#stage-slideover-sidebar nav, aside nav, nav[aria-label]'),
    ].find(visible)
    // The outer shortcuts nav also contains the floating header and footer.
    // Mount inside the link group so the header can't cover our button.
    const shortcuts = nav
      ?.querySelector('nav a[href="/images"], nav a[href^="/?noauth_"]')
      ?.closest('nav')
    const parent = shortcuts || nav || document.body
    if (host.parentNode !== parent) {
      host.style.cssText = nav
        ? 'display:block;flex:none'
        : 'position:fixed;right:14px;bottom:74px;z-index:9999;background:Canvas;color:CanvasText;border-radius:12px;box-shadow:0 2px 14px #8884'
      open.querySelector('span').hidden = !nav
      const header = parent.querySelector(':scope > [data-slot="sidebar-header"]')
      if (header) header.after(host)
      else parent.prepend(host)
    }
  }
  async function scan() {
    if (!chrome.runtime?.id) {
      host.remove()
      observer.disconnect()
      return
    }
    mount()
    const chat = chatId()
    if (paused || !chat || location.pathname.startsWith('/share/')) return
    if (current !== chat) {
      sent.clear()
      current = chat
    }
    const rows = []
    for (const el of document.querySelectorAll('main [data-message-author-role][data-message-id]')) {
      const { messageId: id, messageAuthorRole: role, messageModelSlug: slug } = el.dataset
      const stamp =
        el.getAttribute('data-message-create-time') || el.querySelector('time[datetime]')?.dateTime
      const time = stamp && /^\d+$/.test(stamp) ? Number(stamp) * (stamp.length <= 10 ? 1000 : 1) : stamp
      const row = Insight.record(id, chat, role, el.innerText, slug, time)
      if (row && sent.get(id) !== JSON.stringify(row)) rows.push(row)
    }
    if (!rows.length) return
    try {
      const res = await chrome.runtime.sendMessage({ type: 'rows', rows })
      if (res.error) throw Error(res.error)
      for (const row of rows) sent.set(row.id, JSON.stringify(row))
      open.title = 'Codex Insight'
      open.querySelector('b').textContent = '▂▆▄▇'
    } catch {
      open.title = '统计保存失败，请检查扩展存储空间或刷新页面'
      open.querySelector('b').textContent = '!'
    }
  }
  function schedule() {
    clearTimeout(timer)
    timer = setTimeout(scan, 550)
  }
  addEventListener('resize', schedule)
  const observer = new MutationObserver(schedule)
  observer.observe(document.body, { childList: true, subtree: true, characterData: true })
  for (const event of ['keydown', 'pointerdown', 'wheel', 'touchstart']) {
    addEventListener(
      event,
      (e) => {
        if (e.isTrusted) last = Date.now()
      },
      { capture: true, passive: true },
    )
  }
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.paused) {
      paused = !!changes.paused.newValue
      sent.clear()
      schedule()
    }
  })
  chrome.storage.local.get('paused').then((s) => {
    paused = !!s.paused
    scan()
  })
  const interval = setInterval(() => {
    if (!chrome.runtime?.id) {
      clearInterval(interval)
      observer.disconnect()
      host.remove()
      return
    }
    if (!document.hidden) {
      scan()
      if (!paused && chatId() && document.hasFocus() && Date.now() - last < 60000 && !dialog.open)
        chrome.runtime.sendMessage({ type: 'active', chat: chatId() }).catch(() => {})
    }
  }, 10000)
})()
