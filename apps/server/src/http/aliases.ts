import { currentPath } from '@broto/types'
import type { Roteador } from './context'

export function registerRouteAliases(app: Roteador) {
  app.use('*', async (c, next) => {
    const fresh = currentPath(c.req.path)
    if (!fresh) return next()
    const url = new URL(c.req.url)
    url.pathname = fresh
    const response = await app.fetch(new Request(url.href, c.req.raw), c.env)
    const headers = new Headers(response.headers)
    headers.set('Deprecation', 'true')
    headers.append('Link', `<${fresh}>; rel="successor-version"`)
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: headers,
    })
  })
}
