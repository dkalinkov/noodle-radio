const player = 'https://dkalinkov.github.io/noodle-radio/'
const wallpaper =
  /^\/wallpapers\/(?:(?:1920x1200|2560x1600)\/(?:mascot|poster)\/[a-z0-9-]+\.png|previews\/[a-z0-9-]+\.webp)$/

export default {
  async fetch(request) {
    const url = new URL(request.url)
    if (url.protocol === 'http:') {
      url.protocol = 'https:'
      return Response.redirect(url, 308)
    }
    const home = url.pathname === '/' || url.pathname === '/index.html'
    if (!home && !wallpaper.test(url.pathname)) {
      return new Response('Not found', { status: 404 })
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } })
    }

    // The player reads station, seed and live mode locally. Cache one file for all listeners.
    const headers = new Headers()
    for (const key of ['If-None-Match', 'If-Modified-Since']) {
      const value = request.headers.get(key)
      if (value) headers.set(key, value)
    }
    const origin = await fetch(home ? player : player + url.pathname.slice(1), {
      method: request.method,
      headers,
      cf: { cacheEverything: true, cacheTtlByStatus: { 200: 300, '400-599': -1 } },
    })
    // Keep the zone's four-hour browser cache from delaying new releases.
    const response = new Response(origin.body, origin)
    response.headers.set('Cache-Control', origin.ok || origin.status === 304 ? 'max-age=600' : 'no-store')
    return response
  },
}
