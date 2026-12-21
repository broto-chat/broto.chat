import { infoDoBuild, VERSAO, VERSAO_MINIMA_APP } from '@broto/config'
import type { Contexto } from '../http/contexto'
import { ErroPedido } from '../http/pedido'
import { tokenMetricasCerto } from '../observabilidade'

export function rotas({ app, cfg, travaDeDisco, metricas }: Contexto) {
  app.get('/api/metricas', (c) => {
    if (!tokenMetricasCerto(cfg.METRICAS_TOKEN, c)) throw new ErroPedido(401, 'No access to the metrics.')
    return c.text(metricas.texto())
  })

  app.get('/api/health', (c) =>
    c.json({
      ok: true,
      app: 'broto.chat',
      versao: VERSAO,
      versaoMinimaApp: VERSAO_MINIMA_APP,
      build: infoDoBuild(),
      publico: cfg.PUBLIC_URL,
      maquina: { so: process.platform, arquitetura: process.arch },
      disco: { travado: travaDeDisco.travado },
    }),
  )
}
