import {
  type Agent,
  APPS_CATALOG,
  type Connection,
  type ConnectionUsage,
  type UsageSummary,
} from '@broto/types'
import { criaConexao, registra } from '../criadores'
import { agentes, agora, avisa, conexoes, eu, FERRAMENTAS_DEMO } from '../estado'
import { exige, type Pedido, type Resposta } from '../servidor'

function usosDemo(c: Connection): ConnectionUsage[] {
  const quem = agentes.filter((a) => (a.acessos[`app:${c.id}`] ?? 'nenhum') !== 'nenhum')
  if (!quem.length || !c.ferramentas.length || c.estado !== 'connected') return []
  const n = conexoes.indexOf(c)
  return Array.from({ length: 6 + ((n * 5) % 9) }, (_, i) => {
    const t = c.ferramentas[i % c.ferramentas.length] as Connection['ferramentas'][number]
    const a = quem[i % quem.length] as Agent
    const falhou = i === 2 + n
    return {
      id: `${c.id}-uso-${i}`,
      conexaoId: c.id,
      ferramenta: t.nome,
      titulo: `${c.nome}: ${t.titulo}`,
      agenteId: a.id,
      execucaoId: `demo-${i}`,
      conversaId: null,
      nivel: t.soLeitura ? 'ler' : 'escrever',
      ok: !falhou,
      erro: falhou ? 'The app took too long to respond (120 s).' : null,
      duracaoMs: falhou ? 120_000 : 300 + ((i * 731) % 2400),
      em: agora() - (i * i * 47 + 12 + n * 95) * 60_000,
    }
  })
}

export function rotas(p: Pedido): Resposta | undefined {
  const [, , r2, r3, r4, r5, r6] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'conexoes': {
      if (!r3) {
        if (m === 'POST') {
          const app = String(b.app ?? 'mcp')
          const nome = String(b.nome ?? APPS_CATALOG.find((x) => x.id === app)?.nome ?? 'App')
          const auth = b.autenticacao === 'automatico' ? 'nenhuma' : b.autenticacao
          const c = criaConexao(app, {
            nome,
            ...(Array.isArray(b.cabecalhos)
              ? { cabecalhos: (b.cabecalhos as { nome: string }[]).map((h) => h.nome) }
              : {}),
            ...(typeof b.url === 'string' ? { url: b.url } : {}),
            ...(Array.isArray(b.args) ? { args: b.args as string[] } : {}),
            ...(b.transporte ? { transporte: b.transporte as Connection['transporte'] } : {}),
            ...(auth ? { autenticacao: auth as Connection['autenticacao'] } : {}),
          })
          const quem = (b.agentes as string[] | undefined) ?? agentes.map((x) => x.id)
          for (const ag of agentes) {
            if (!quem.includes(ag.id)) continue
            ag.acessos = { ...ag.acessos, [`app:${c.id}`]: 'escrever' }
            avisa({ tipo: 'agente', agente: ag })
          }
          registra('conexao.criada', `Added the connection ${c.nome}`, { tipo: 'person', id: eu.id })
          avisa({ tipo: 'conexao', conexao: c })
          return [201, { conexao: c, entrar: null }]
        }
        return [200, conexoes]
      }
      if (r3 === 'usos' && !r4) {
        const resumo: Record<string, UsageSummary> = {}
        for (const cx of conexoes) {
          const u = usosDemo(cx)
          const semana = u.filter((x) => x.em > agora() - 7 * 86_400_000)
          resumo[cx.id] = {
            ultimo: u[0]?.em ?? null,
            usos: semana.length,
            falhas: semana.filter((x) => !x.ok).length,
          }
        }
        return [200, resumo]
      }
      const c = exige(conexoes.find((x) => x.id === r3))
      if (r4 === 'usos') return [200, usosDemo(c)]
      if (r4 === 'ferramentas' && r6 === 'leitura' && m === 'PUT') {
        c.ferramentas = c.ferramentas.map((x) =>
          x.nome === decodeURIComponent(r5 ?? '')
            ? { ...x, leituraDaPessoa: b.soLeitura === true, alterada: false }
            : x,
        )
        avisa({ tipo: 'conexao', conexao: c })
        return [200, c]
      }
      if (r4 === 'testar' || r4 === 'reconectar') {
        if (r4 === 'reconectar' && Array.isArray(b.cabecalhos))
          c.cabecalhos = (b.cabecalhos as { nome: string }[]).map((h) => h.nome)
        Object.assign(c, { estado: 'ligada', erro: null, atualizadoEm: agora() })
        if (!c.ferramentas.length) c.ferramentas = FERRAMENTAS_DEMO[c.app] ?? FERRAMENTAS_DEMO.mcp ?? []
        avisa({ tipo: 'conexao', conexao: c })
        return [200, { conexao: c, entrar: null }]
      }
      if (m === 'DELETE') {
        conexoes.splice(conexoes.indexOf(c), 1)
        for (const ag of agentes) {
          if (`app:${c.id}` in ag.acessos) {
            const { [`app:${c.id}`]: _, ...resto } = ag.acessos
            ag.acessos = resto
            avisa({ tipo: 'agente', agente: ag })
          }
        }
        avisa({ tipo: 'conexao', conexao: c, removida: true })
        return [200, { ok: true }]
      }
      if (typeof b.nome === 'string') c.nome = b.nome
      if (b.ligada === false) c.estado = 'disconnected'
      if (b.ligada === true) {
        c.estado = 'connected'
        c.erro = null
      }
      c.atualizadoEm = agora()
      avisa({ tipo: 'conexao', conexao: c })
      return [200, c]
    }

    case 'catalogo-apps':
      return [200, { stdio: true, apps: APPS_CATALOG }]
  }
  return undefined
}
