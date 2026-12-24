import type { Banco } from '@broto/db'
import { TabelaZeladoria } from '@broto/db/zeladoria'
import { DEFAULT_HOUSEKEEPING, type HousekeepingPanel, type Workspace } from '@broto/tipos'
import { z } from 'zod'
import type { Contexto } from '../http/contexto'
import { corpo } from '../http/pedido'

function painel(db: Banco, ws: Workspace): HousekeepingPanel {
  const ajustes = ws.ajustes.zeladoria ?? DEFAULT_HOUSEKEEPING
  const tabela = new TabelaZeladoria(db)
  return {
    ligada: ajustes.ligada,
    zeladorId: ajustes.agenteId,
    achados: tabela.abertos(ws.id),
    pastas: tabela.medicoes(ws.id),
    feitos: db.eventos(ws.id, 20, { tipo: 'zeladoria.' }).map((e) => ({ em: e.criadoEm, resumo: e.resumo })),
  }
}

export function rotas({ w, db, exige }: Contexto) {
  w.get('/housekeeping', (c) => c.json(painel(db, c.get('workspace'))))

  w.put('/housekeeping', async (c) => {
    exige(c, 'workspace.ajustes')
    const ws = c.get('workspace')
    const b = await corpo(c, z.object({ ligada: z.boolean() }))
    const atual = ws.ajustes.zeladoria ?? DEFAULT_HOUSEKEEPING
    let agenteId = atual.agenteId
    if (b.ligada) {
      const zelador = agenteId
        ? db.agente(agenteId)
        : db.agentes(ws.id, true).find((a) => a.arquivado && a.funcao === 'Zeladoria')
      if (zelador?.arquivado) db.atualizaAgente(zelador.id, { arquivado: false, estado: 'idle' })
      agenteId = zelador?.id ?? null
    }
    const novo = db.atualizaWorkspace(ws.id, {
      ajustes: { zeladoria: { ligada: b.ligada, agenteId } },
    }) as Workspace
    db.registra({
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
