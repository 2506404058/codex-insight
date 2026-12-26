// Deterministic sample sessions. No log reader is called.
const { aggregate } = require('../plugins/codex-insight/server.cjs')
module.exports = function demo() {
  const sessions = new Map()
  const now = new Date()
  const today = now.toLocaleDateString('sv-SE')
  const weights = [
    4, 7, 3, 9, 5, 2, 6, 8, 3, 1, 3, 4, 7, 3, 8, 5, 4, 3, 6, 1, 4, 7, 3, 4, 7, 5, 9, 6, 11, 8,
  ]
  for (let i = 0; i < 30; i++) {
    const d = new Date(now)
    d.setDate(now.getDate() - 29 + i)
    const date = d.toLocaleDateString('sv-SE')
    for (let j = 0; j < 2; j++) {
      const turns = weights[i] + j,
        input = turns * (j ? 13500 : 23500)
      const cached = Math.floor(input * (0.68 + ((i * 7 + j * 3) % 26) / 100))
      const output = turns * 740
      const name = j ? 'Model B' : 'Model A'
      sessions.set(i + '-' + j, {
        rows: [{ date, name, input, cached, output, total: input + output }],
        project: ['atlas', 'horizon', 'studio', 'paper'][i % 4],
        activity: {
          [date]: {
            turns,
            calls: turns * 3,
            ms: turns * 52000,
            reasoning: turns * 220,
            tools: { terminal: turns * 2, edit: turns, search: j },
            commands: { node: turns, git: turns },
            skills: { docs: j, design: 1 },
            times: { 思考: turns * 21000, 回复: turns * 12000, 工具: turns * 16000 },
          },
        },
        limits:
          date === today
            ? {
                demo: {
                  time: now.toISOString(),
                  primary: {
                    used_percent: 26,
                    window_minutes: 300,
                    resets_at: Math.floor(+now / 1000) + 10900,
                  },
                  secondary: {
                    used_percent: 48,
                    window_minutes: 10080,
                    resets_at: Math.floor(+now / 1000) + 291600,
                  },
                },
              }
            : {},
      })
    }
  }
  return { ...aggregate(sessions), demo: true }
}
