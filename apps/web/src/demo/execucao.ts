import {
  type Agente,
  type Aprovacao,
  categoriaDe,
  DELEGACAO_ABERTA,
  type Delegacao,
  decide as decideAutonomia,
  type Execucao,
  type Parte,
  type Passo,
  type Risco,
  verificaPorRegras,
} from '@broto/tipos'
import { agente, criaExecucao, criaMensagem, defineEstado } from './criadores'
import {
  agora,
  aprovacoes,
  avisa,
  continuacoes,
  delegacoes,
  espera,
  esperasDelegacao,
  filas,
  MIN,
  novoId,
  paradas,
  rotinas,
  setores,
  tarefas,
  ws,
} from './estado'
import { planeja } from './planeja'

export interface Plano {
  passos: string[]
  delega?: { para: Agente; pedido: string }
  aprova?: {
    ferramenta: string
    titulo: string
    resumo: string
    risco: Risco
    argumentos: Record<string, unknown>
    nivel?: 'ler' | 'escrever'
  }
  conclui: (e: Execucao, a: Agente) => { texto: string; partes?: Parte[] }
  textoAntes?: string
}

export function enfileira(e: Execucao) {
  const antes = filas.get(e.agenteId) ?? Promise.resolve()
  const proxima = antes.then(() => roda(e)).catch(() => {})
  filas.set(e.agenteId, proxima)
}

export function salva(e: Execucao, d: Partial<Execucao>) {
  Object.assign(e, d, { atualizadoEm: agora() })
  avisa({ tipo: 'execucao', execucao: e })
}

function posta(e: Execucao, a: Agente, texto: string, partes: Parte[]) {
  if (!e.conversaId) return
  const m = criaMensagem({
    conversaId: e.conversaId,
    threadId: e.threadId,
    autorTipo: 'agente',
    autorId: a.id,
    texto,
    partes,
    execucaoId: e.id,
  })
  avisa({ tipo: 'mensagem', conversaId: e.conversaId, mensagem: m })
}

export async function anda(e: Execucao, a: Agente, textos: string[]) {
  for (const t of textos) {
    if (paradas.has(e.id)) return false
    const p: Passo = { texto: t, estado: 'rodando', em: agora() }
    salva(e, { passos: [...e.passos, p] })
    defineEstado(a, 'trabalhando', t)
    await espera(700 + Math.random() * 700)
    if (paradas.has(e.id)) return false
    salva(e, { passos: e.passos.map((x) => (x === p ? { ...x, estado: 'feito' } : x)) })
  }
  return true
}

export async function roda(e: Execucao) {
  const a = agente(e.agenteId)
  if (!a || paradas.has(e.id)) return
  if (a.pausado) {
    const erro = `${a.nome} is paused. Turn them back on in their profile to continue.`
    salva(e, { estado: 'falhou', erro })
    posta(e, a, '', [{ tipo: 'erro', texto: erro }])
    return
  }
  salva(e, { estado: 'rodando' })
  marcaDelegacaoDemo(e, 'trabalhando')
  defineEstado(a, 'pensando', e.titulo)
  await espera(900 + Math.random() * 600)
  if (paradas.has(e.id)) return

  const plano = planeja(e, a)
  if (!(await anda(e, a, plano.passos))) return

  if (plano.delega) {
    await delegaDemo(e, a, plano.delega.para, plano.delega.pedido)
    return
  }
  const veredito = plano.aprova ? vereditoDemo(a, plano.aprova) : null
  if (plano.aprova && veredito?.decisao === 'negar') {
    salva(e, {
      passos: [...e.passos, { texto: `${plano.aprova.titulo} (blocked)`, estado: 'falhou', em: agora() }],
    })
    termina(
      e,
      a,
      `I did not do it: ${veredito.motivo}. If you need it, ask whoever manages autonomy to change the rule.`,
      [],
    )
    return
  }
  const verificado =
    plano.aprova && veredito?.verificar
      ? verificaPorRegras(
          {
            ferramenta: plano.aprova.ferramenta,
            categoria: categoriaDe({
              nome: plano.aprova.ferramenta,
              grupo: GRUPO_DEMO[plano.aprova.ferramenta] ?? '',
            }),
            risco: plano.aprova.risco,
            nivel: plano.aprova.nivel ?? 'escrever',
          },
          `${plano.aprova.ferramenta} ${plano.aprova.resumo}`,
          e.pedido,
        )
      : null
  if (plano.aprova && verificado && !verificado.permitir) {
    salva(e, {
      passos: [
        ...e.passos,
        { texto: `${plano.aprova.titulo} (blocked by the checker)`, estado: 'falhou', em: agora() },
      ],
    })
    termina(
      e,
      a,
      `The automatic mode checker blocked "${plano.aprova.titulo}": ${verificado.motivo}. I did not find another safe way; if that action is really what you want, tell me in those words.`,
      [],
    )
    return
  }
  if (plano.aprova && veredito?.decisao === 'perguntar') {
    const ap: Aprovacao = {
      id: novoId('ap'),
      workspaceId: ws.id,
      execucaoId: e.id,
      agenteId: a.id,
      conversaId: e.conversaId,
      ferramenta: plano.aprova.ferramenta,
      argumentos: plano.aprova.argumentos,
      titulo: plano.aprova.titulo,
      resumo: plano.aprova.resumo,
      risco: plano.aprova.risco,
      motivo: veredito.motivo,
      liberavel: veredito.liberavel,
      estado: 'pendente',
      decididaPor: null,
      decididaEm: null,
      criadoEm: agora(),
    }
    aprovacoes.unshift(ap)
    marcaDelegacaoDemo(e, 'precisa_info')
    avisa({ tipo: 'aprovacao', aprovacao: ap })
    salva(e, {
      estado: 'esperando',
      passos: [...e.passos, { texto: ap.titulo, estado: 'esperando', em: agora() }],
    })
    posta(e, a, plano.textoAntes ?? 'I need your OK to continue.', [
      { tipo: 'aprovacao', aprovacaoId: ap.id },
    ])
    defineEstado(a, 'esperando', ap.titulo)
    const decisao = await new Promise<'aprovada' | 'recusada'>((r) => {
      continuacoes.set(e.id, () => r(ap.estado === 'aprovada' ? 'aprovada' : 'recusada'))
    })
    continuacoes.delete(e.id)
    if (paradas.has(e.id)) return
    salva(e, {
      estado: 'rodando',
      passos: e.passos.map((x) =>
        x.estado === 'esperando' ? { ...x, estado: decisao === 'aprovada' ? 'feito' : 'falhou' } : x,
      ),
    })
    if (decisao === 'recusada') {
      defineEstado(a, 'pensando', e.titulo)
      await espera(800)
      termina(e, a, 'All right, I did not do it. If you want another way, just ask.', [])
      return
    }
    defineEstado(a, 'trabalhando', plano.aprova.titulo)
    await espera(1400)
  }
  if (paradas.has(e.id)) return
  const r = plano.conclui(e, a)
  termina(e, a, r.texto, r.partes ?? [])
}

export function termina(e: Execucao, a: Agente, texto: string, partes: Parte[]) {
  const entrada = 1800 + Math.round(Math.random() * 5000)
  const saida = 300 + Math.round(Math.random() * 1500)
  const comPassos: Parte[] = e.passos.length
    ? [
        {
          tipo: 'passos',
          itens: e.passos.map((p) => ({ ...p, estado: p.estado === 'rodando' ? 'feito' : p.estado })),
        },
        ...partes,
      ]
    : partes
  posta(e, a, texto, comPassos)
  salva(e, { estado: 'pronta', tokensEntrada: entrada, tokensSaida: saida })
  defineEstado(a, 'respondeu')
  fechaDelegacaoDemo(e, 'concluida', texto)
  if (e.tarefaId) {
    const t = tarefas.find((x) => x.id === e.tarefaId)
    if (t) {
      Object.assign(t, { estado: 'revisao', atualizadoEm: agora() })
      avisa({ tipo: 'tarefa', tarefa: t })
    }
  }
  if (e.rotinaId) {
    const r = rotinas.find((x) => x.id === e.rotinaId)
    if (r) {
      r.ultimoEstado = 'pronta'
      avisa({ tipo: 'rotina', rotina: r })
    }
  }
}

function vereditoDemo(a: Agente, x: NonNullable<Plano['aprova']>) {
  const s = setores.find((st) => st.id === a.setorId)
  return decideAutonomia(
    {
      ferramenta: x.ferramenta,
      categoria: categoriaDe({ nome: x.ferramenta, grupo: GRUPO_DEMO[x.ferramenta] ?? '' }),
      risco: x.risco,
      nivel: x.nivel ?? 'escrever',
      ...(x.ferramenta === 'cofre_pedir' || x.ferramenta === 'pedir_ajuda_na_tela'
        ? { pedePessoa: true }
        : {}),
    },
    {
      workspace: ws.ajustes.autonomia,
      setor: s ? { nome: s.nome, politica: s.autonomia } : null,
      agente: { nome: a.nome, politica: a.autonomia, sempreAprovado: a.sempreAprovado },
    },
  )
}

const GRUPO_DEMO: Record<string, string> = {
  rodar_comando: 'comandos',
  escrever_arquivo: 'arquivos',
  chamar_api: 'web',
  cofre_pedir: 'cofre',
  navegador_preencher: 'computador',
  pedir_ajuda_na_tela: 'computador',
}

async function delegaDemo(e: Execucao, de: Agente, para: Agente, pedido: string) {
  const d: Delegacao = {
    id: novoId('dl'),
    workspaceId: ws.id,
    deAgenteId: de.id,
    paraAgenteId: para.id,
    origemExecucaoId: e.id,
    chamadaId: novoId('ch'),
    execucaoId: null,
    conversaId: e.conversaId,
    pedido,
    contexto: `The person asked: ${e.pedido.slice(0, 200)}`,
    espera: true,
    estado: 'enviada',
    resultado: '',
    erro: null,
    profundidade: 0,
    cadeia: [de.id],
    prazoEm: agora() + 30 * MIN,
    criadoEm: agora(),
    atualizadoEm: agora(),
  }
  delegacoes.unshift(d)
  avisa({ tipo: 'delegacao', delegacao: d })
  salva(e, {
    estado: 'esperando',
    passos: [...e.passos, { texto: `Ask ${para.nome}`, estado: 'esperando', em: agora() }],
  })
  posta(e, de, `I will ask ${para.nome}, who handles this, and continue with the answer.`, [
    { tipo: 'delegacao', delegacaoId: d.id },
  ])
  defineEstado(de, 'trabalhando', `Waiting on ${para.nome}`)
  const x = criaExecucao({
    agenteId: para.id,
    conversaId: e.conversaId,
    pedido: `${de.nome} asked: ${pedido}`,
    titulo: `Request from ${de.nome}`,
  })
  x.delegacaoId = d.id
  Object.assign(d, { execucaoId: x.id })
  avisa({ tipo: 'execucao', execucao: x })
  const fim = await new Promise<Delegacao>((r) => {
    esperasDelegacao.set(d.id, r)
    roda(x)
  })
  esperasDelegacao.delete(d.id)
  if (paradas.has(e.id)) return
  salva(e, {
    estado: 'rodando',
    passos: e.passos.map((p) =>
      p.estado === 'esperando' ? { ...p, estado: fim.estado === 'concluida' ? 'feito' : 'falhou' } : p,
    ),
  })
  defineEstado(de, 'pensando', e.titulo)
  await espera(900)
  termina(
    e,
    de,
    fim.estado === 'concluida'
      ? `${para.nome} replied. In short: ${fim.resultado.split('\n')[0]?.slice(0, 240) ?? ''}`
      : `${para.nome} could not do it (${fim.erro ?? fim.estado}). Want me to try another way?`,
    [],
  )
}

function marcaDelegacaoDemo(e: Execucao, estado: 'trabalhando' | 'precisa_info') {
  const d = delegacoes.find((x) => x.id === e.delegacaoId)
  if (!d || !DELEGACAO_ABERTA.includes(d.estado)) return
  Object.assign(d, { estado, atualizadoEm: agora() })
  avisa({ tipo: 'delegacao', delegacao: d })
}

export function fechaDelegacaoDemo(e: Execucao, estado: 'concluida' | 'falhou' | 'cancelada', texto: string) {
  const d = delegacoes.find((x) => x.id === e.delegacaoId)
  if (!d || !DELEGACAO_ABERTA.includes(d.estado)) return
  Object.assign(d, estado === 'concluida' ? { estado, resultado: texto } : { estado, erro: texto }, {
    atualizadoEm: agora(),
  })
  avisa({ tipo: 'delegacao', delegacao: d })
  esperasDelegacao.get(d.id)?.(d)
}

export const hora = (t: number) =>
  new Date(t).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
