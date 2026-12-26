import type { Db } from '@broto/db'
import type { Apps, Motor } from '@broto/engine'
import {
  APPS_CATALOG,
  appKey,
  type Connection,
  type GithubEvent,
  type Id,
  matchWithRoutine,
  type Notice,
  type Routine,
  readGithubWhen,
} from '@broto/types'
import type { Clocks } from '../clocks'
import type { DiskLock } from '../diskLock'
import { HourLimit, MAX_TRIGGERS_PER_HOUR } from '../githubLimit'
import { GithubWatcher } from '../githubWatcher'

export interface DepsGithub {
  db: Db
  apps: Apps
  motor: Motor
  relogios: Clocks
  travaDeDisco: DiskLock
  avisa: (ws: Id, a: Notice) => void
  liga: (connection: Connection, personId: Id) => Promise<unknown>
  busca: typeof fetch
}

export function createGithub({ db, apps, motor, relogios, travaDeDisco, avisa, liga, busca }: DepsGithub) {
  const agentReadGithub = (r: Routine) => {
    const a = db.agent(r.agenteId)
    return !!a && !a.arquivado && apps.agentReadGithub(a)
  }
  const githubLimit = new HourLimit()
  const githubDelivery = (ws: Id, e: GithubEvent) => {
    for (const r of db.routines(ws)) {
      if (!r.ativa || r.gatilho !== 'github' || !agentReadGithub(r)) continue
      const f = readGithubWhen(r.quando)
      if (!f || !matchWithRoutine(f, e)) continue
      if (!githubLimit.attempt(r.id, Date.now())) continue
      motor.fireRoutine(r, e.resumo, e.chave, true, `${r.nome} · ${e.chave}`)
    }
  }
  const githubWatcher = new GithubWatcher({
    busca,
    repos: () => {
      const m = new Map<string, Set<string>>()
      for (const r of db.activeGithubRoutines()) {
        const f = readGithubWhen(r.quando)
        if (!f?.repo || !agentReadGithub(r)) continue
        m.set(r.workspaceId, (m.get(r.workspaceId) ?? new Set()).add(f.repo))
      }
      return m
    },
    token: (ws) => apps.teamTokenGithub(ws),
    entrega: githubDelivery,
  })
  relogios.aCada(() => {
    if (!travaDeDisco.travado) void githubWatcher.step()
  }, 15_000)
  const githubRoutineNotice = (r: Routine, repo: string): string => {
    if (!agentReadGithub(r)) return 'the agent has no access to GitHub'
    const est = repo ? githubWatcher.state(r.workspaceId, repo) : null
    if (est?.erro) return est.erro
    if (githubLimit.cut(r.id, Date.now()))
      return `went over ${MAX_TRIGGERS_PER_HOUR} triggers per hour and left facts out`
    if (est?.publico) return 'public repository: anyone can write what the agent reads'
    return ''
  }
  const enableGithubTools = (ws: Id, who: Id) => {
    if (db.connections(ws).some((x) => x.autenticacao === 'github-app')) return
    const model = APPS_CATALOG.find((x) => x.id === 'github')
    if (!model) return
    const connection = db.createConnection({
      workspaceId: ws,
      app: 'github',
      nome: 'GitHub (broto app)',
      slug: db.freeSlug(ws, 'github'),
      transporte: 'http',
      url: model.url ?? '',
      args: [],
      autenticacao: 'github-app',
    })
    for (const a of db.agents(ws)) {
      const fresh = db.updateAgent(a.id, { acessos: { ...a.acessos, [appKey(connection.id)]: 'write' } })
      if (fresh) avisa(ws, { tipo: 'agente', agente: fresh })
    }
    db.register({
      workspaceId: ws,
      tipo: 'conexao.criada',
      atorTipo: 'person',
      atorId: who,
      resumo: 'Turned on the GitHub tools through the broto app',
      dados: { conexaoId: connection.id, app: 'github', autenticacao: 'github-app' },
    })
    avisa(ws, { tipo: 'conexao', conexao: connection })
    void liga(connection, who).catch(() => {})
  }
  return {
    entregaGithub: githubDelivery,
    vigiaGithub: githubWatcher,
    avisoRotinaGithub: githubRoutineNotice,
    ligaFerramentasGithub: enableGithubTools,
  }
}
