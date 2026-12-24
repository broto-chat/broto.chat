import type { Db } from '@broto/db'
import { HousekeepingTable } from '@broto/db/housekeeping'
import { DEFAULT_HOUSEKEEPING, type HousekeepingPanel, type Workspace } from '@broto/types'
import { z } from 'zod'
import type { RouteContext } from '../http/context'
import { body } from '../http/request'

function painel(db: Db, ws: Workspace): HousekeepingPanel {
  const ajustes = ws.ajustes.zeladoria ?? DEFAULT_HOUSEKEEPING
  const tabela = new HousekeepingTable(db)
  return {
    ligada: ajustes.ligada,
    zeladorId: ajustes.agenteId,
    achados: tabela.open(ws.id),
    pastas: tabela.measurements(ws.id),
    feitos: db.events(ws.id, 20, { tipo: 'zeladoria.' }).map((e) => ({ em: e.criadoEm, resumo: e.resumo })),
  }
}

export function rotas({ w, db, exige }: RouteContext) {
  w.get('/housekeeping', (c) => c.json(painel(db, c.get('workspace'))))

  w.put('/housekeeping', async (c) => {
    exige(c, 'workspace.ajustes')
    const ws = c.get('workspace')
    const b = await body(c, z.object({ ligada: z.boolean() }))
    const atual = ws.ajustes.zeladoria ?? DEFAULT_HOUSEKEEPING
    let agenteId = atual.agenteId
    if (b.ligada) {
      const zelador = agenteId
        ? db.agent(agenteId)
        : db.agents(ws.id, true).find((a) => a.arquivado && a.funcao === 'Zeladoria')
      if (zelador?.arquivado) db.updateAgent(zelador.id, { arquivado: false, estado: 'idle' })
      agenteId = zelador?.id ?? null
    }
    const novo = db.updateWorkspace(ws.id, {
      ajustes: { zeladoria: { ligada: b.ligada, agenteId } },
    }) as Workspace
    db.register({
      workspaceId: ws.id,
      tipo: b.ligada ? 'zeladoria.ligada' : 'zeladoria.desligada',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: b.ligada ? 'Turned on the housekeeping' : 'Turned off the housekeeping',
      dados: { agenteId },
    })
    return c.json(painel(db, novo))
  })
}
