import { novoGancho } from '@broto/engine'
import type { StoppedWatcher, Watcher } from '@broto/types'
import type { Context } from 'hono'
import type { RouteContext } from '../http/context'
import { ofWs, RequestError } from '../http/request'

const stoppedView = (v: Watcher): StoppedWatcher => ({
  id: v.id,
  agenteId: v.agenteId,
  tipo: v.tipo,
  motivo: v.motivo,
  nome: String((v.tipo === 'page' ? v.alvo.url : v.alvo.nome) ?? ''),
  stoppedAt: v.stoppedAt ?? 0,
})

export function watchersRoutes({ w, cfg, db, motor, visao, permissoes, exige, exigeFalar }: RouteContext) {
  const stopped = (c: Context) =>
    db.stoppedWatchers(c.get('workspace').id, Date.now()).filter((v) => visao(c).ve(v.agenteId))
  const listed = (c: Context) => {
    if (permissoes(c).has('workspace.ajustes')) return stopped(c)
    const person = c.get('pessoa').id
    return stopped(c).filter((v) => v.conversaId && db.participates(v.conversaId, person))
  }
  const one = (c: Context) => {
    exige(c, 'workspace.ajustes')
    const found = stopped(c).find((v) => v.id === c.req.param('id'))
    if (!found) throw new RequestError(404, 'Not found.')
    return found
  }
  const register = (c: Context, v: Watcher, type: string, summary: string) =>
    db.register({
      workspaceId: v.workspaceId,
      tipo: type,
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: summary,
      dados: { vigiaId: v.id, agenteId: v.agenteId },
    })

  w.get('/watchers/stopped', (c) => c.json(listed(c).map(stoppedView)))

  w.post('/watchers/:id/resume', (c) => {
    const v = one(c)
    if (v.tipo === 'process') throw new RequestError(409, "A process watch can't be turned back on.")
    const ws = c.get('workspace')
    const person = c.get('pessoa').id
    const agent = ofWs(db.agent(v.agenteId), ws)
    exigeFalar(c, agent)
    const moved = !v.conversaId || !db.participates(v.conversaId, person)
    const hook = v.tipo === 'hook' ? novoGancho() : null
    db.resumeWatcher(v.id, {
      pessoaId: person,
      conversaId: moved ? motor.direct(ws.id, person, agent).id : v.conversaId,
      threadId: moved ? null : v.threadId,
      proximaEm: hook ? v.expiraEm : Date.now(),
      tokenHash: hook?.hash ?? null,
    })
    register(c, v, 'vigia.religada', 'Turned a watch back on')
    return c.json({ url: hook ? `${cfg.PUBLIC_URL}/api/hook/${hook.token}` : null })
  })

  w.delete('/watchers/:id', (c) => {
    const v = one(c)
    db.updateWatcher(v.id, { alvo: { ...v.alvo, dismissed: true } })
    register(c, v, 'vigia.descartada', 'Dismissed a stopped watch')
    return c.json({ ok: true })
  })
}
