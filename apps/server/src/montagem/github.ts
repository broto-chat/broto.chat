import type { Banco } from '@broto/db'
import type { Apps, Motor } from '@broto/motor'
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
} from '@broto/tipos'
import { LimiteHora, MAX_DISPAROS_HORA } from '../limiteGithub'
import type { Relogios } from '../relogios'
import type { TravaDeDisco } from '../travaDeDisco'
import { VigiaGithub } from '../vigiaGithub'

export interface DepsGithub {
  db: Banco
  apps: Apps
  motor: Motor
  relogios: Relogios
  travaDeDisco: TravaDeDisco
  avisa: (ws: Id, a: Notice) => void
  liga: (conexao: Connection) => Promise<unknown>
  busca: typeof fetch
}

export function criaGithub({ db, apps, motor, relogios, travaDeDisco, avisa, liga, busca }: DepsGithub) {
  const agenteLeGithub = (r: Routine) => {
    const a = db.agente(r.agenteId)
    return !!a && !a.arquivado && apps.agenteLeGithub(a)
  }
  const limiteGithub = new LimiteHora()
  const entregaGithub = (ws: Id, e: GithubEvent) => {
    for (const r of db.rotinas(ws)) {
      if (!r.ativa || r.gatilho !== 'github' || !agenteLeGithub(r)) continue
      const f = readGithubWhen(r.quando)
      if (!f || !matchWithRoutine(f, e)) continue
      if (!limiteGithub.tenta(r.id, Date.now())) continue
      motor.disparaRotina(r, e.resumo, e.chave, true, `${r.nome} · ${e.chave}`)
    }
  }
  const vigiaGithub = new VigiaGithub({
    busca,
    repos: () => {
      const m = new Map<string, Set<string>>()
      for (const r of db.rotinasGithubAtivas()) {
        const f = readGithubWhen(r.quando)
        if (!f?.repo || !agenteLeGithub(r)) continue
        m.set(r.workspaceId, (m.get(r.workspaceId) ?? new Set()).add(f.repo))
      }
      return m
    },
    token: (ws) => apps.tokenGithubDoTime(ws),
    entrega: entregaGithub,
  })
  relogios.aCada(() => {
    if (!travaDeDisco.travado) void vigiaGithub.passo()
  }, 15_000)
  const avisoRotinaGithub = (r: Routine, repo: string): string => {
    if (!agenteLeGithub(r)) return 'the agent has no access to GitHub'
    const est = repo ? vigiaGithub.estado(r.workspaceId, repo) : null
    if (est?.erro) return est.erro
    if (limiteGithub.cortou(r.id, Date.now()))
      return `went over ${MAX_DISPAROS_HORA} triggers per hour and left facts out`
    if (est?.publico) return 'public repository: anyone can write what the agent reads'
    return ''
  }
  const ligaFerramentasGithub = (ws: Id, quem: Id) => {
    if (db.conexoes(ws).some((x) => x.autenticacao === 'github-app')) return
    const modelo = APPS_CATALOG.find((x) => x.id === 'github')
    if (!modelo) return
    const conexao = db.criaConexao({
      workspaceId: ws,
      app: 'github',
      nome: 'GitHub (broto app)',
      slug: db.slugLivre(ws, 'github'),
      transporte: 'http',
      url: modelo.url ?? '',
      args: [],
      autenticacao: 'github-app',
    })
    for (const a of db.agentes(ws)) {
      const novo = db.atualizaAgente(a.id, { acessos: { ...a.acessos, [appKey(conexao.id)]: 'escrever' } })
      if (novo) avisa(ws, { tipo: 'agente', agente: novo })
    }
    db.registra({
      workspaceId: ws,
      tipo: 'conexao.criada',
      atorTipo: 'person',
      atorId: quem,
      resumo: 'Turned on the GitHub tools through the broto app',
      dados: { conexaoId: conexao.id, app: 'github', autenticacao: 'github-app' },
    })
    avisa(ws, { tipo: 'conexao', conexao })
    void liga(conexao).catch(() => {})
  }
  return { entregaGithub, vigiaGithub, avisoRotinaGithub, ligaFerramentasGithub }
}
