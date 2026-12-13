// Expose only the player, comparison and published artwork.
const fs = require('node:fs')
const http = require('node:http')
const os = require('node:os')
const path = require('node:path')
const { once } = require('node:events')
const { pipeline } = require('node:stream/promises')

const files = new Map([
  ['/', 'Noodle-Radio.html'],
  ['/Noodle-Radio.html', 'Noodle-Radio.html'],
  ['/Noodle-Radio.mp3', 'Noodle-Radio.mp3'],
])
const wallpapers = path.join(__dirname, 'dist/wallpapers')
if (fs.existsSync(wallpapers)) {
  for (const file of fs.readdirSync(wallpapers, { recursive: true })) {
    if (/\.(png|webp)$/.test(file)) files.set('/wallpapers/' + file, 'dist/wallpapers/' + file)
  }
}
const types = {
  '.mp3': 'audio/mpeg',
  '.html': 'text/html; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
}
async function serve(req, res) {
  const name = files.get(req.url.split('?')[0])
  if (!name) {
    res.writeHead(404).end()
    return
  }
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end()
    return
  }
  let file
  try {
    // A rebuild can replace the player during a request. Get the length
    // and the content from the same open version of the file.
    file = await fs.promises.open(path.join(__dirname, name), 'r')
    const { size } = await file.stat()
    const audio = name.endsWith('.mp3')
    const headers = {
      'Content-Type': types[path.extname(name)],
      'Cache-Control': 'no-cache',
    }
    if (audio) headers['Accept-Ranges'] = 'bytes'
    // Media elements probe the comparison and seek with single byte ranges.
    const range = audio && req.method === 'GET' && /^bytes=(\d*)-(\d*)$/i.exec(req.headers.range)
    let start = 0,
      end = size - 1
    if (range && (range[1] || range[2])) {
      start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]))
      if (range[1] && range[2]) end = Math.min(end, Number(range[2]))
      if (start > end) {
        res.writeHead(416, { 'Content-Range': 'bytes */' + size }).end()
        return
      }
      headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + size
    }
    headers['Content-Length'] = end - start + 1
    res.writeHead(headers['Content-Range'] ? 206 : 200, headers)
    if (req.method === 'HEAD' || !size) return res.end()
    await pipeline(file.createReadStream({ start, end }), res)
  } catch (error) {
    if (res.headersSent || res.destroyed) res.destroy()
    else res.writeHead(error.code === 'ENOENT' ? 404 : 500).end()
  } finally {
    await file?.close()
  }
}

async function start() {
  const hosts = ['127.0.0.1']
  for (const [name, addresses] of Object.entries(os.networkInterfaces())) {
    if (!name.startsWith('wl') && !fs.existsSync('/sys/class/net/' + name + '/wireless')) continue
    for (const address of addresses)
      if (address.family === 'IPv4' && !address.internal) hosts.push(address.address)
  }
  const first = Number(process.env.PORT || 8787)
  if (!Number.isInteger(first) || first < 1 || first > 65535)
    throw Error('PORT must be an integer from 1 to 65535')
  const last = process.env.PORT ? first : first + 30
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
module.exports = serve
if (require.main === module) {
  start().catch((err) => {
    console.error(err.message)
    process.exitCode = 1
  })
}
