// Expose only the player and comparison, even though sources and archives live here too.
const fs = require('node:fs')
const http = require('node:http')
const os = require('node:os')
const path = require('node:path')
const { once } = require('node:events')

const files = new Map([
  ['/', 'Noodle-Radio.html'],
  ['/Noodle-Radio.html', 'Noodle-Radio.html'],
  ['/Noodle-Radio.mp3', 'Noodle-Radio.mp3'],
])
function serve(req, res) {
  const name = files.get(req.url.split('?')[0])
  if (!name || !['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(404).end()
    return
  }
  const file = path.join(__dirname, name)
  fs.stat(file, (err, stat) => {
    if (err) {
      res.writeHead(404).end()
      return
    }
    res.writeHead(200, {
      'Content-Length': stat.size,
      'Content-Type': name.endsWith('.mp3') ? 'audio/mpeg' : 'text/html; charset=utf-8',
      'Cache-Control': 'no-cache',
    })
    if (req.method === 'HEAD') return res.end()
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res)
  })
}

async function start() {
  const hosts = ['127.0.0.1']
  for (const [name, addresses] of Object.entries(os.networkInterfaces())) {
    if (!name.startsWith('wl') && !fs.existsSync('/sys/class/net/' + name + '/wireless')) continue
    for (const address of addresses)
      if (address.family === 'IPv4' && !address.internal) hosts.push(address.address)
  }
  const first = Number(process.env.PORT || 8787)
  const last = first + (process.env.PORT ? 0 : 30)
  for (let port = first; port <= last; port++) {
    const servers = []
    try {
      for (const host of hosts) {
        const server = http.createServer(serve)
        server.listen(port, host)
        await once(server, 'listening')
        servers.push(server)
      }
      for (const host of hosts) console.log('Noodle Radio  http://' + host + ':' + port + '/')
      return
    } catch (error) {
      for (const server of servers) server.close()
      if (error.code !== 'EADDRINUSE' || port === last) throw error
    }
  }
}
start().catch((err) => {
  console.error(err.message)
  process.exitCode = 1
})
