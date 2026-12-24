import {
  type Agent,
  APPS_CATALOG,
  type Connection,
  type ConnectionUsage,
  type UsageSummary,
} from '@broto/types'
import { createConnection, register } from '../criadores'
import { ensure, type RequestRecord, type ResponseRecord } from '../server'
import { agents, connections, DEMO_TOOLS, eu, notify, now } from '../state'

function demoUsages(c: Connection): ConnectionUsage[] {
  const who = agents.filter((a) => (a.acessos[`app:${c.id}`] ?? 'nenhum') !== 'nenhum')
  if (!who.length || !c.ferramentas.length || c.estado !== 'connected') return []
  const n = connections.indexOf(c)
  return Array.from({ length: 6 + ((n * 5) % 9) }, (_, i) => {
    const t = c.ferramentas[i % c.ferramentas.length] as Connection['ferramentas'][number]
    const a = who[i % who.length] as Agent
    const failed = i === 2 + n
    return {
      id: `${c.id}-uso-${i}`,
      conexaoId: c.id,
      ferramenta: t.nome,
      titulo: `${c.nome}: ${t.titulo}`,
      agenteId: a.id,
      execucaoId: `demo-${i}`,
      conversaId: null,
      nivel: t.soLeitura ? 'ler' : 'escrever',
      ok: !failed,
      erro: failed ? 'The app took too long to respond (120 s).' : null,
      duracaoMs: failed ? 120_000 : 300 + ((i * 731) % 2400),
      em: now() - (i * i * 47 + 12 + n * 95) * 60_000,
    }
  })
}

export function connectionsRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [, , r2, r3, r4, r5, r6] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'conexoes': {
      if (!r3) {
        if (m === 'POST') {
          const app = String(b.app ?? 'mcp')
          const name = String(b.nome ?? APPS_CATALOG.find((x) => x.id === app)?.nome ?? 'App')
          const auth = b.autenticacao === 'automatico' ? 'nenhuma' : b.autenticacao
          const c = createConnection(app, {
            nome: name,
            ...(Array.isArray(b.cabecalhos)
              ? { cabecalhos: (b.cabecalhos as { nome: string }[]).map((h) => h.nome) }
              : {}),
            ...(typeof b.url === 'string' ? { url: b.url } : {}),
            ...(Array.isArray(b.args) ? { args: b.args as string[] } : {}),
            ...(b.transporte ? { transporte: b.transporte as Connection['transporte'] } : {}),
            ...(auth ? { autenticacao: auth as Connection['autenticacao'] } : {}),
          })
          const who = (b.agentes as string[] | undefined) ?? agents.map((x) => x.id)
          for (const agentEntry of agents) {
            if (!who.includes(agentEntry.id)) continue
            agentEntry.acessos = { ...agentEntry.acessos, [`app:${c.id}`]: 'escrever' }
            notify({ tipo: 'agente', agente: agentEntry })
          }
          register('conexao.criada', `Added the connection ${c.nome}`, { tipo: 'person', id: eu.id })
          notify({ tipo: 'conexao', conexao: c })
          return [201, { conexao: c, entrar: null }]
        }
        return [200, connections]
      }
      if (r3 === 'usos' && !r4) {
        const summary: Record<string, UsageSummary> = {}
        for (const cx of connections) {
          const u = demoUsages(cx)
          const week = u.filter((x) => x.em > now() - 7 * 86_400_000)
          summary[cx.id] = {
            ultimo: u[0]?.em ?? null,
            usos: week.length,
            falhas: week.filter((x) => !x.ok).length,
          }
        }
        return [200, summary]
      }
      const c = ensure(connections.find((x) => x.id === r3))
      if (r4 === 'usos') return [200, demoUsages(c)]
      if (r4 === 'ferramentas' && r6 === 'leitura' && m === 'PUT') {
        c.ferramentas = c.ferramentas.map((x) =>
          x.nome === decodeURIComponent(r5 ?? '')
            ? { ...x, leituraDaPessoa: b.soLeitura === true, alterada: false }
            : x,
        )
        notify({ tipo: 'conexao', conexao: c })
        return [200, c]
      }
      if (r4 === 'testar' || r4 === 'reconectar') {
        if (r4 === 'reconectar' && Array.isArray(b.cabecalhos))
          c.cabecalhos = (b.cabecalhos as { nome: string }[]).map((h) => h.nome)
        Object.assign(c, { estado: 'ligada', erro: null, atualizadoEm: now() })
        if (!c.ferramentas.length) c.ferramentas = DEMO_TOOLS[c.app] ?? DEMO_TOOLS.mcp ?? []
        notify({ tipo: 'conexao', conexao: c })
        return [200, { conexao: c, entrar: null }]
      }
      if (m === 'DELETE') {
        connections.splice(connections.indexOf(c), 1)
        for (const agentEntry of agents) {
          if (`app:${c.id}` in agentEntry.acessos) {
            const { [`app:${c.id}`]: _, ...resto } = agentEntry.acessos
            agentEntry.acessos = resto
            notify({ tipo: 'agente', agente: agentEntry })
          }
        }
        notify({ tipo: 'conexao', conexao: c, removida: true })
        return [200, { ok: true }]
      }
      if (typeof b.nome === 'string') c.nome = b.nome
      if (b.ligada === false) c.estado = 'disconnected'
      if (b.ligada === true) {
        c.estado = 'connected'
        c.erro = null
      }
      c.atualizadoEm = now()
      notify({ tipo: 'conexao', conexao: c })
      return [200, c]
    }

    case 'catalogo-apps':
      return [200, { stdio: true, apps: APPS_CATALOG }]
  }
  return undefined
}
