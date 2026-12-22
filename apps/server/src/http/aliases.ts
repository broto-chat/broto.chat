import { caminhoAtual } from '@broto/tipos'
import type { Roteador } from './contexto'

export function registraAliasesDeRotas(app: Roteador) {
  app.use('*', async (c, next) => {
    const novo = caminhoAtual(c.req.path)
    if (!novo) return next()
    const url = new URL(c.req.url)
    url.pathname = novo
    const resposta = await app.fetch(new Request(url.href, c.req.raw), c.env)
    const cabecalhos = new Headers(resposta.headers)
    cabecalhos.set('Deprecation', 'true')
    cabecalhos.append('Link', `<${novo}>; rel="successor-version"`)
    return new Response(resposta.body, {
      status: resposta.status,
      statusText: resposta.statusText,
      headers: cabecalhos,
    })
  })
}
