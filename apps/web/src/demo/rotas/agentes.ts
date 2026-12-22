import { type Agente, criaCiclo, mesmaLembranca } from '@broto/tipos'
import {
  agente,
  agentePorNome,
  comDescricao,
  conversaParaLista,
  criaAgente,
  criaMemoria,
  criaMensagem,
  direta,
  disco,
  registra,
} from '../criadores'
import {
  agentes,
  agora,
  avisa,
  DIA,
  ErroPedido,
  eu,
  eventos,
  execucoes,
  memorias,
  pessoas,
  rotinas,
  ws,
} from '../estado'
import { exige, type Pedido, type Resposta } from '../servidor'

export function rotas(p: Pedido): Resposta | undefined {
  const [, , r2, r3, r4, r5] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'agentes': {
      if (!r3) {
        if (m === 'POST') {
          const nome = String(b.nome ?? '').trim()
          if (!nome) throw new ErroPedido(400, 'Give the agent a name.')
          if (agentePorNome(nome)) throw new ErroPedido(409, `An agent named ${nome} already exists.`)
          const a = criaAgente({ ...(b as Partial<Agente>), nome })
          registra('agente.criado', `Created the agent ${a.nome}`, { tipo: 'pessoa', id: eu.id })
          avisa({ tipo: 'agente', agente: a })
          const dm = direta(a)
          const oi = criaMensagem({
            conversaId: dm.id,
            autorTipo: 'agente',
            autorId: a.id,
            texto: `Hi! I'm ${a.nome}${a.funcao ? `, ${a.funcao.toLowerCase()}` : ''}. Tell me what you need: I can write documents, create tasks and schedule follow-ups.`,
          })
          dm.lidaEm = oi.criadoEm
          avisa({ tipo: 'conversa', conversa: conversaParaLista(dm) })
          return [201, { agente: a, conversaId: dm.id }]
        }
        return [200, agentes.filter((a) => p.busca.get('arquivados') === '1' || !a.arquivado)]
      }
      if (r3 === 'lote' && m === 'POST') {
        const feitos: Agente[] = []
        const recusados: { id: string; nome: string; motivo: string }[] = []
        for (const it of b.itens as (Partial<Agente> & { id: string })[]) {
          const a = agente(it.id)
          if (!a) continue
          const { id: _, ...mud } = it
          if (mud.respondeA && criaCiclo(a.id, mud.respondeA, agentes)) {
            recusados.push({ id: a.id, nome: a.nome, motivo: 'would close a loop' })
            continue
          }
          Object.assign(a, mud)
          feitos.push(a)
          avisa({ tipo: 'agente', agente: a })
        }
        if (feitos.length)
          registra(
            'agente.lote',
            `Changed ${feitos.length === 1 ? feitos[0]?.nome : `${feitos.length} agents`} at once`,
            { tipo: 'pessoa', id: eu.id },
          )
        return [200, { feitos, recusados }]
      }
      const a = exige(agente(r3))
      if (!r4) {
        if (m === 'PATCH') {
          const novo = b as Partial<Agente>
          if (novo.nome && novo.nome.toLowerCase() !== a.nome.toLowerCase() && agentePorNome(novo.nome))
            throw new ErroPedido(409, `An agent named ${novo.nome} already exists.`)
          if (novo.respondeA && criaCiclo(a.id, novo.respondeA, agentes))
            throw new ErroPedido(409, 'That would end up with an agent reporting to itself.')
          const antes = Object.fromEntries(Object.keys(novo).map((k) => [k, a[k as keyof Agente]]))
          Object.assign(a, novo)
          registra(
            'agente.alterado',
            `Changed ${Object.keys(novo).join(', ')} of ${a.nome}`,
            { tipo: 'pessoa', id: eu.id },
            { agenteId: a.id, antes },
          )
          avisa({ tipo: 'agente', agente: a })
          return [200, a]
        }
        const semana = agora() - 7 * DIA
        const meus = execucoes.filter((e) => e.agenteId === a.id).sort((x, y) => y.criadoEm - x.criadoEm)
        const daSemana = meus.filter((e) => e.criadoEm >= semana)
        return [
          200,
          {
            agente: a,
            execucoes: meus.slice(0, 20),
            rotinas: rotinas.filter((r) => r.agenteId === a.id).map(comDescricao),
            uso: {
              execucoes: daSemana.length,
              entrada: daSemana.reduce((x, e) => x + e.tokensEntrada, 0),
              saida: daSemana.reduce((x, e) => x + e.tokensSaida, 0),
            },
          },
        ]
      }
      if (r4 === 'arquivar') {
        if (ws.ajustes.principalId === a.id) ws.ajustes.principalId = null
        Object.assign(a, { arquivado: true, estado: 'dormindo' })
        registra('agente.arquivado', `Archived ${a.nome}`, { tipo: 'pessoa', id: eu.id })
        avisa({ tipo: 'agente', agente: a })
        return [200, a]
      }
      if (r4 === 'conversa') return [200, conversaParaLista(direta(a))]
      if (r4 === 'duplicar') {
        let n = `${a.nome} 2`
        for (let i = 3; agentePorNome(n); i++) n = `${a.nome} ${i}`
        const {
          id: _i,
          nome: _n,
          estado: _e,
          atividade: _at,
          estadoDesde: _ed,
          criadoEm: _c,
          pausado: _p,
          maquinaId: _m,
          ...resto
        } = a
        const novo = criaAgente({ ...resto, nome: n })
        registra('agente.criado', `Duplicated ${a.nome} as ${n}`, { tipo: 'pessoa', id: eu.id })
        avisa({ tipo: 'agente', agente: novo })
        const dm = direta(novo)
        avisa({ tipo: 'conversa', conversa: conversaParaLista(dm) })
        return [201, { agente: novo, conversaId: dm.id }]
      }
      if (r4 === 'versoes')
        return [
          200,
          eventos
            .filter(
              (e) =>
                e.tipo === 'agente.alterado' &&
                e.dados.agenteId === a.id &&
                typeof (e.dados.antes as { instrucoes?: unknown } | undefined)?.instrucoes === 'string',
            )
            .map((e) => ({
              em: e.criadoEm,
              por: pessoas.find((x) => x.id === e.atorId)?.nome ?? 'System',
              instrucoes: (e.dados.antes as { instrucoes: string }).instrucoes,
            })),
        ]
      if (r4 === 'memoria' && r5 === 'organizar' && m === 'POST') {
        const minhas = memorias.filter((x) => x.agenteId === a.id && x.estado === 'active')
        const antes = minhas.length
        const vistas: typeof minhas = []
        for (const x of minhas) {
          const igual = vistas.find((v) => mesmaLembranca(v.texto, x.texto))
          if (igual && x.origem === 'agente') memorias.splice(memorias.indexOf(x), 1)
          else vistas.push(x)
        }
        const depois = memorias.filter((x) => x.agenteId === a.id && x.estado === 'active').length
        return [200, { antes, depois, juntadas: 0, removidas: antes - depois }]
      }
      if (r4 === 'memorias') {
        if (m === 'POST') {
          const texto = String(b.texto ?? '').trim()
          if (!texto) throw new ErroPedido(400, 'Write what the agent should remember.')
          const nova = criaMemoria(a, texto.slice(0, 500), 'pessoa')
          avisa({ tipo: 'memoria', memoria: nova })
          return [201, nova]
        }
        return [200, memorias.filter((x) => x.agenteId === a.id)]
      }
      if (r4 === 'arquivos') {
        const pasta = (p.busca.get('pasta') ?? '.').replace(/^\.\/?/, '').replace(/\/$/, '')
        const pre = pasta ? `${pasta}/` : ''
        const itens = new Map<string, { nome: string; pasta: boolean; tamanho: number }>()
        for (const [caminho, conteudo] of disco(a.id)) {
          if (!caminho.startsWith(pre)) continue
          const resto = caminho.slice(pre.length)
          const [primeiro, ...mais] = resto.split('/')
          if (!primeiro) continue
          itens.set(
            primeiro,
            mais.length
              ? { nome: primeiro, pasta: true, tamanho: 0 }
              : { nome: primeiro, pasta: false, tamanho: new Blob([conteudo]).size },
          )
        }
        return [
          200,
          [...itens.values()].sort(
            (x, y) => Number(y.pasta) - Number(x.pasta) || x.nome.localeCompare(y.nome),
          ),
        ]
      }
      break
    }
  }
  return undefined
}
