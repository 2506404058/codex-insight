const test = require('node:test')
const assert = require('node:assert/strict')
const I = require('../extension/metrics.js')
const stamp = 1700000000
const user = I.record('a', 'thread', 'user', '1234', 'gpt', null)
test('counts visible text without retaining it', () => {
  assert.equal(user.tokens, 1)
  assert.equal(I.tokens('你好'), 2)
  assert.equal(I.tokens('😀'), 2)
  assert.ok(!JSON.stringify(user).includes('1234'))
  assert.equal(I.record('a', 'thread', 'tool', 'hi'), undefined)
  assert.equal(I.record('a', 'thread', 'user', ' '), undefined)
})
test('retains the first observed date and largest streamed text estimate', () => {
  const next = I.merge(user, { ...user, day: '2025-01-01', tokens: 11 }, 'live')
  assert.equal(next.day, user.day)
  assert.equal(I.merge(next, user, 'live').tokens, 11)
})
test('imports current branch, skips hidden and malformed records and stops cycles', () => {
  const message = {
    author: { role: 'user' },
    create_time: stamp,
    id: 'a',
    content: { content_type: 'text', parts: ['first', {}] },
  }
  const rows = I.history([
    {
      id: 'thread',
      current_node: 'a',
      mapping: {
        a: { parent: 'b', message },
        b: {
          parent: 'a',
          message: { ...message, id: 'b', metadata: { is_visually_hidden_from_conversation: true } },
        },
        c: { message: { ...message, id: 'c' } },
      },
    },
  ])
  assert.equal(rows.length, 1)
  assert.equal(rows[0].tokens, 2)
  const saved = I.merge(user, rows[0], 'import')
  assert.equal(saved.day, I.day(new Date(stamp * 1000)))
  assert.deepEqual(I.merge(saved, user, 'live'), saved)
  assert.deepEqual(I.merge(saved, rows[0], 'import'), saved)
  assert.throws(() => I.history({}))
})
test('aggregates separate input and output totals, activity and unlabelled models', () => {
  const reply = I.record('b', 'thread', 'assistant', 'abc', 'auto', null)
  const day = I.summarize({
    'msg:a': user,
    'msg:b': reply,
    ['active:' + user.day]: 30,
    paused: true,
  }).get(user.day)
  assert.deepEqual(
    [day.sent, day.replies, day.input, day.output, day.active, day.chats.size, day.models.get('未标注')],
    [1, 1, 1, 1, 30, 1, 1],
  )
  assert.equal(I.summarize({}).size, 0)
})
