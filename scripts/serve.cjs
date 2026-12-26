const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')
const dir = path.resolve(__dirname, '../plugins/codex-insight')

function browserPage() {
  const page = fs.readFileSync(path.join(dir, 'dashboard.html'), 'utf8')
  const [common, bridge] = page.split('<!-- host bridge -->')
  if (!bridge) throw new Error('Missing host bridge boundary')
  return (
    common +
    `<script>
 async function refresh(){
   try {
     const r=await fetch('/data',{headers:{'X-Insight':'dashboard'}})
     if(!r.ok)throw Error()
     render(await r.json())
   }catch{$('status').textContent='无法读取数据，请检查本地服务。'}
 }
 $('refresh').onclick=refresh
 $('range').onchange=()=>data&&render(data)
 refresh()
 setInterval(()=>{if(!document.hidden)refresh()},60000)
 </script></body></html>`
  )
}

function createServer(report) {
  const page = browserPage()
  const server = http.createServer((req, res) => {
    const host = '127.0.0.1:' + server.address().port
    const json = req.url === '/data'
    if (
      req.method !== 'GET' ||
      req.headers.host !== host ||
      (req.headers.origin && req.headers.origin !== 'http://' + host) ||
      (json ? req.headers['x-insight'] !== 'dashboard' : req.url !== '/')
    ) {
      res.writeHead(403)
      res.end()
      return
    }
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'",
    )
    res.setHeader('Content-Type', (json ? 'application/json' : 'text/html') + '; charset=utf-8')
    try {
      res.end(json ? JSON.stringify(report()) : page)
    } catch {
      res.writeHead(500)
      res.end()
    }
  })
  return server
}
if (require.main === module) {
  const demo = process.argv.includes('--demo')
  const report = demo ? require('./demo.cjs') : require(path.join(dir, 'server.cjs')).report
  const server = createServer(report)
  server.listen(0, '127.0.0.1', () =>
    console.log(
      (demo ? 'Demo' : 'Local') +
        ' · http://127.0.0.1:' +
        server.address().port +
        '/  (Ctrl+C to stop)',
    ),
  )
}
module.exports = { browserPage, createServer }
