const $ = (id) => document.getElementById(id)
async function request(msg) {
  const result = await chrome.runtime.sendMessage(msg)
  if (result.error) throw Error(result.error)
  return result.value
}
async function update() {
  const { paused, syncOff, syncState, synced, snapshot } = await chrome.storage.local.get([
    'paused',
    'syncOff',
    'syncState',
    'synced',
    'snapshot',
  ])
  $('connection').textContent = [
    syncOff ? '已暂停同步' : syncState || '未配对或等待连接',
    synced ? '上次成功 ' + new Date(synced).toLocaleString() : '',
    ...(snapshot?.devices || []).map((d) => d.name + ' ' + new Date(d.at).toLocaleString()),
  ]
    .filter(Boolean)
    .join(' · ')
  $('toggleSync').textContent = syncOff ? '恢复同步' : '暂停同步'
  $('toggleSync').onclick = () => request({ type: 'toggleSync', off: !syncOff })
  $('syncNow').disabled = !!syncOff
  $('pause').textContent = paused ? '恢复记录' : '暂停记录'
  $('pause').onclick = () => request({ type: 'pause', value: !paused })
}
chrome.storage.onChanged.addListener(update)
$('syncNow').onclick = async () => {
  $('connection').textContent = '正在连接…'
  const result = await request({ type: 'sync' })
  await update()
  if (result !== '已同步') $('connection').textContent = result
}
update()
$('clear').onclick = async () => {
  if (confirm('清空当前浏览器配置的统计并暂停记录？下次成功同步时也会清除本配置的共享记录。')) {
    await request({ type: 'clear' })
    await chats()
    $('status').textContent = '统计已清空，记录已暂停。'
  }
}
$('files').onchange = async () => {
  let count = 0
  $('files').disabled = $('clear').disabled = true
  try {
    for (const file of $('files').files) {
      $('status').textContent = '正在本地解析…'
      const rows = Insight.history(JSON.parse(await file.text()))
      for (let i = 0; i < rows.length; i += 250) {
        count += await request({ type: 'import', rows: rows.slice(i, i + 250) })
        $('status').textContent = '已更新 ' + count + ' 条'
      }
    }
    $('status').textContent = '完成，新增或校正 ' + count + ' 条消息。未变化或不支持的记录已跳过。'
  } catch {
    $('status').textContent = '导入中断，已更新 ' + count + ' 条。请检查 JSON 格式和扩展剩余空间。'
  } finally {
    await chats()
    $('files').value = ''
    $('files').disabled = $('clear').disabled = false
  }
}

async function chats() {
  const data = await chrome.storage.local.get(null)
  const old = $('chat').value
  const ids = [
    ...new Set(
      Object.keys(data)
        .filter((k) => k.startsWith('msg:'))
        .map((k) => data[k].chat),
    ),
  ]
  $('chat').replaceChildren(...ids.map((id) => new Option(id, id)))
  if (ids.includes(old)) $('chat').value = old
  $('chat').onchange = () => {
    $('bound').textContent = data['owner:' + $('chat').value] || '未归属'
  }
  $('chat').onchange()
}
for (const op of ['bind', 'unbind'])
  $(op).onclick = async () => {
    try {
      await request({
        type: 'assign',
        chat: $('chat').value,
        owner: op === 'bind' ? $('owner').value.trim() : null,
      })
      await chats()
    } catch {
      $('bound').textContent = '请选中会话并填写正确编号，更换账号前请先解除原绑定。'
    }
  }
chats()
