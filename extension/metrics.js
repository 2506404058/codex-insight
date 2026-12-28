const Insight = (() => {
  function day(date) {
    return [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0'),
    ].join('-')
  }
  function shift(date, n) {
    const d = new Date(date)
    d.setDate(d.getDate() + n)
    return d
  }
  function tokens(text) {
    let units = 0
    for (const c of text) units += c.codePointAt(0) < 128 ? 0.25 : c.length
    return Math.ceil(units)
  }
  function model(value) {
    return typeof value === 'string' && /^[a-z0-9._:-]{1,80}$/i.test(value) && value !== 'auto'
      ? value
      : '未标注'
  }
  const validId = (id) => typeof id === 'string' && /^[\w-]{1,128}$/.test(id)
  function record(id, chat, role, text, slug, time) {
    if (!validId(chat) || !validId(id) || !['user', 'assistant'].includes(role) || !text.trim()) return
    const date = new Date(time)
    const dated =
      time != null && Number.isFinite(+date) && date.getFullYear() >= 2022 && +date <= Date.now() + 60000
    return {
      id,
      chat,
      role,
      model: role === 'assistant' ? model(slug) : '',
      tokens: tokens(text.trim()),
      day: day(dated ? date : new Date()),
      dated,
    }
  }
  function history(chats) {
    if (!Array.isArray(chats)) throw Error('请选择 conversations.json 或其分卷文件')
    const result = []
    for (const c of chats) {
      const seen = new Set()
      let key = c?.current_node
      while (key && !seen.has(key)) {
        seen.add(key)
        const node = c.mapping?.[key],
          m = node?.message
        key = node?.parent
        if (
          !m?.create_time ||
          m.metadata?.is_visually_hidden_from_conversation ||
          !Array.isArray(m.content?.parts) ||
          (m.recipient && m.recipient !== 'all') ||
          !['text', 'multimodal_text'].includes(m.content.content_type)
        )
          continue
        const row = record(
          m.id,
          c.conversation_id || c.id,
          m.author?.role,
          m.content.parts.filter((p) => typeof p === 'string').join('\n'),
          m.metadata?.model_slug,
          m.create_time * 1000,
        )
        if (row?.dated) result.push(row)
      }
    }
    return result
  }
  function merge(old, row, source) {
    if (!old) return { ...row, source }
    if (old.source === 'import' && source !== 'import') return old
    return {
      ...row,
      source,
      day: row.dated ? row.day : old.day,
      dated: old.dated || row.dated,
      model: row.model === '未标注' ? old.model : row.model,
      tokens: source === 'import' ? row.tokens : Math.max(old.tokens, row.tokens),
    }
  }
  function summarize(data) {
    const days = new Map()
    for (const [key, row] of Object.entries(data)) {
      if (!key.startsWith('msg:') && !key.startsWith('active:')) continue
      const date = key.startsWith('msg:') ? row.day : key.slice(7)
      if (!days.has(date))
        days.set(date, {
          sent: 0,
          replies: 0,
          input: 0,
          output: 0,
          active: 0,
          estimated: 0,
          chats: new Set(),
          models: new Map(),
        })
      const d = days.get(date)
      if (typeof row === 'number') {
        d.active = row
        continue
      }
      d.chats.add(row.chat)
      if (!row.dated) d.estimated++
      if (row.role === 'user') {
        d.sent++
        d.input += row.tokens
      } else {
        d.replies++
        d.output += row.tokens
        d.models.set(row.model, (d.models.get(row.model) || 0) + 1)
      }
    }
    return days
  }
  return { day, shift, tokens, record, history, merge, summarize }
})()
if (typeof module !== 'undefined') module.exports = Insight
