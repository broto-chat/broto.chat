import type { Db } from '@broto/db'
import { HousekeepingTable } from '@broto/db/housekeeping'
import {
  DEFAULT_HOUSEKEEPING,
  type HousekeepingPanel,
  type Workspace,
  type WorkspaceLanguage,
} from '@broto/types'
import { z } from 'zod'
import { eventsInLanguage } from '../auditLanguage'
import type { RouteContext } from '../http/context'
import { requestLanguage } from '../http/language'
import { body } from '../http/request'

function panel(db: Db, ws: Workspace, language: WorkspaceLanguage): HousekeepingPanel {
  const settings = ws.ajustes.zeladoria ?? DEFAULT_HOUSEKEEPING
  const table = new HousekeepingTable(db)
  return {
    ligada: settings.ligada,
    zeladorId: settings.agenteId,
    achados: table.open(ws.id),
    pastas: table.measurements(ws.id),
    feitos: eventsInLanguage(language, db.events(ws.id, 20, { tipo: 'zeladoria.' })).map((e) => ({
      em: e.criadoEm,
      resumo: e.resumo,
    })),
  }
}

export function housekeepingRoutes({ w, db, exige }: RouteContext) {
  w.get('/housekeeping', (c) => c.json(panel(db, c.get('workspace'), requestLanguage(c))))

  w.put('/housekeeping', async (c) => {
    exige(c, 'workspace.ajustes')
    const ws = c.get('workspace')
    const b = await body(c, z.object({ ligada: z.boolean() }))
    const current = ws.ajustes.zeladoria ?? DEFAULT_HOUSEKEEPING
    let agentId = current.agenteId
    if (b.ligada) {
      const housekeeper = agentId
        ? db.agent(agentId)
        : db.agents(ws.id, true).find((a) => a.arquivado && a.funcao === 'Zeladoria')
      if (housekeeper?.arquivado) db.updateAgent(housekeeper.id, { arquivado: false, estado: 'idle' })
      agentId = housekeeper?.id ?? null
    }
    const fresh = db.updateWorkspace(ws.id, {
      ajustes: { zeladoria: { ligada: b.ligada, agenteId: agentId } },
    }) as Workspace
    db.register({
      workspaceId: ws.id,
      tipo: b.ligada ? 'zeladoria.ligada' : 'zeladoria.desligada',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: b.ligada ? 'Turned on the housekeeping' : 'Turned off the housekeeping',
      dados: { agenteId: agentId },
    })
    return c.json(panel(db, fresh, requestLanguage(c)))
  })
}
