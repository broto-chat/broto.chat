import { buildInfo, VERSAO_MINIMA_APP, VERSION } from '@broto/config'
import type { RouteContext } from '../http/context'
import { RequestError } from '../http/request'
import { tokenMetricasCerto } from '../observabilidade'

export function healthRoutes({ app, cfg, travaDeDisco, metricas }: RouteContext) {
  app.get('/api/metrics', (c) => {
    if (!tokenMetricasCerto(cfg.METRICAS_TOKEN, c)) throw new RequestError(401, 'No access to the metrics.')
    return c.text(metricas.texto())
  })

  app.get('/api/health', (c) =>
    c.json({
      ok: true,
      app: 'broto.chat',
      versao: VERSION,
      versaoMinimaApp: VERSAO_MINIMA_APP,
      build: buildInfo(),
      publico: cfg.PUBLIC_URL,
      maquina: { so: process.platform, arquitetura: process.arch },
      disco: { travado: travaDeDisco.travado },
    }),
  )
}
