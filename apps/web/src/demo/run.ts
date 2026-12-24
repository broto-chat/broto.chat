import {
  type Agent,
  type Approval,
  categoryOf,
  type Delegation,
  decide as decideAutonomia,
  OPEN_DELEGATION,
  type Part,
  type Risk,
  type Run,
  type Step,
  verifyByRules,
} from '@broto/types'
import { agent, createMessage, createRun, setState } from './criadores'
import { planeja } from './plan'
import {
  approvals,
  continuations,
  delegations,
  delegationWaits,
  departments,
  MIN,
  newId,
  notify,
  now,
  queues,
  routines,
  stopped,
  tasks,
  wait,
  ws,
} from './state'

export interface Plan {
  passos: string[]
  delega?: { para: Agent; pedido: string }
  aprova?: {
    ferramenta: string
    titulo: string
    resumo: string
    risco: Risk
    argumentos: Record<string, unknown>
    nivel?: 'ler' | 'escrever'
  }
  conclui: (e: Run, a: Agent) => { texto: string; partes?: Part[] }
  textoAntes?: string
}

export function enqueue(e: Run) {
  const before = queues.get(e.agenteId) ?? Promise.resolve()
  const next = before.then(() => exec(e)).catch(() => {})
  queues.set(e.agenteId, next)
}

export function save(e: Run, d: Partial<Run>) {
  Object.assign(e, d, { atualizadoEm: now() })
  notify({ tipo: 'execucao', execucao: e })
}

function post(e: Run, a: Agent, text: string, parts: Part[]) {
  if (!e.conversaId) return
  const m = createMessage({
    conversaId: e.conversaId,
    threadId: e.threadId,
    autorTipo: 'agent',
    autorId: a.id,
    texto: text,
    partes: parts,
    execucaoId: e.id,
  })
  notify({ tipo: 'mensagem', conversaId: e.conversaId, mensagem: m })
}

export async function anda(e: Run, a: Agent, texts: string[]) {
  for (const t of texts) {
    if (stopped.has(e.id)) return false
    const p: Step = { texto: t, estado: 'rodando', em: now() }
    save(e, { passos: [...e.passos, p] })
    setState(a, 'working', t)
    await wait(700 + Math.random() * 700)
    if (stopped.has(e.id)) return false
    save(e, { passos: e.passos.map((x) => (x === p ? { ...x, estado: 'feito' } : x)) })
  }
  return true
}

export async function exec(e: Run) {
  const a = agent(e.agenteId)
  if (!a || stopped.has(e.id)) return
  if (a.pausado) {
    const error = `${a.nome} is paused. Turn them back on in their profile to continue.`
    save(e, { estado: 'failed', erro: error })
    post(e, a, '', [{ tipo: 'error', texto: error }])
    return
  }
  save(e, { estado: 'running' })
  demoDelegationMark(e, 'working')
  setState(a, 'thinking', e.titulo)
  await wait(900 + Math.random() * 600)
  if (stopped.has(e.id)) return

  const plan = planeja(e, a)
  if (!(await anda(e, a, plan.passos))) return

  if (plan.delega) {
    await delegateDemo(e, a, plan.delega.para, plan.delega.pedido)
    return
  }
  const verdict = plan.aprova ? demoVerdict(a, plan.aprova) : null
  if (plan.aprova && verdict?.decisao === 'negar') {
    save(e, {
      passos: [...e.passos, { texto: `${plan.aprova.titulo} (blocked)`, estado: 'falhou', em: now() }],
    })
    finish(
      e,
      a,
      `I did not do it: ${verdict.motivo}. If you need it, ask whoever manages autonomy to change the rule.`,
      [],
    )
    return
  }
  const verified =
    plan.aprova && verdict?.verificar
      ? verifyByRules(
          {
            ferramenta: plan.aprova.ferramenta,
            categoria: categoryOf({
              nome: plan.aprova.ferramenta,
              grupo: DEMO_GROUP[plan.aprova.ferramenta] ?? '',
            }),
            risco: plan.aprova.risco,
            nivel: plan.aprova.nivel ?? 'escrever',
          },
          `${plan.aprova.ferramenta} ${plan.aprova.resumo}`,
          e.pedido,
        )
      : null
  if (plan.aprova && verified && !verified.permitir) {
    save(e, {
      passos: [
        ...e.passos,
        { texto: `${plan.aprova.titulo} (blocked by the checker)`, estado: 'falhou', em: now() },
      ],
    })
    finish(
      e,
      a,
      `The automatic mode checker blocked "${plan.aprova.titulo}": ${verified.motivo}. I did not find another safe way; if that action is really what you want, tell me in those words.`,
      [],
    )
    return
  }
  if (plan.aprova && verdict?.decisao === 'perguntar') {
    const approval: Approval = {
      id: newId('ap'),
      workspaceId: ws.id,
      execucaoId: e.id,
      agenteId: a.id,
      conversaId: e.conversaId,
      ferramenta: plan.aprova.ferramenta,
      argumentos: plan.aprova.argumentos,
      titulo: plan.aprova.titulo,
      resumo: plan.aprova.resumo,
      risco: plan.aprova.risco,
      motivo: verdict.motivo,
      liberavel: verdict.liberavel,
      estado: 'pending',
      decididaPor: null,
      decididaEm: null,
      criadoEm: now(),
    }
    approvals.unshift(approval)
    demoDelegationMark(e, 'needs_info')
    notify({ tipo: 'aprovacao', aprovacao: approval })
    save(e, {
      estado: 'waiting',
      passos: [...e.passos, { texto: approval.titulo, estado: 'esperando', em: now() }],
    })
    post(e, a, plan.textoAntes ?? 'I need your OK to continue.', [
      { tipo: 'approval', aprovacaoId: approval.id },
    ])
    setState(a, 'waiting', approval.titulo)
    const decision = await new Promise<'approved' | 'declined'>((r) => {
      continuations.set(e.id, () => r(approval.estado === 'approved' ? 'approved' : 'declined'))
    })
    continuations.delete(e.id)
    if (stopped.has(e.id)) return
    save(e, {
      estado: 'running',
      passos: e.passos.map((x) =>
        x.estado === 'esperando' ? { ...x, estado: decision === 'approved' ? 'feito' : 'falhou' } : x,
      ),
    })
    if (decision === 'declined') {
      setState(a, 'thinking', e.titulo)
      await wait(800)
      finish(e, a, 'All right, I did not do it. If you want another way, just ask.', [])
      return
    }
    setState(a, 'working', plan.aprova.titulo)
    await wait(1400)
  }
  if (stopped.has(e.id)) return
  const r = plan.conclui(e, a)
  finish(e, a, r.texto, r.partes ?? [])
}

export function finish(e: Run, a: Agent, text: string, parts: Part[]) {
  const input = 1800 + Math.round(Math.random() * 5000)
  const output = 300 + Math.round(Math.random() * 1500)
  const withSteps: Part[] = e.passos.length
    ? [
        {
          tipo: 'steps',
          itens: e.passos.map((p) => ({ ...p, estado: p.estado === 'rodando' ? 'feito' : p.estado })),
        },
        ...parts,
      ]
    : parts
  post(e, a, text, withSteps)
  save(e, { estado: 'ready', tokensEntrada: input, tokensSaida: output })
  setState(a, 'replied')
  closeDemoDelegation(e, 'completed', text)
  if (e.tarefaId) {
    const t = tasks.find((x) => x.id === e.tarefaId)
    if (t) {
      Object.assign(t, { estado: 'review', atualizadoEm: now() })
      notify({ tipo: 'tarefa', tarefa: t })
    }
  }
  if (e.rotinaId) {
    const r = routines.find((x) => x.id === e.rotinaId)
    if (r) {
      r.ultimoEstado = 'ready'
      notify({ tipo: 'rotina', rotina: r })
    }
  }
}

function demoVerdict(a: Agent, x: NonNullable<Plan['aprova']>) {
  const s = departments.find((st) => st.id === a.setorId)
  return decideAutonomia(
    {
      ferramenta: x.ferramenta,
      categoria: categoryOf({ nome: x.ferramenta, grupo: DEMO_GROUP[x.ferramenta] ?? '' }),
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

const DEMO_GROUP: Record<string, string> = {
  rodar_comando: 'comandos',
  escrever_arquivo: 'arquivos',
  chamar_api: 'web',
  cofre_pedir: 'cofre',
  navegador_preencher: 'computador',
  pedir_ajuda_na_tela: 'computador',
}

async function delegateDemo(e: Run, from: Agent, target: Agent, request: string) {
  const d: Delegation = {
    id: newId('dl'),
    workspaceId: ws.id,
    deAgenteId: from.id,
    paraAgenteId: target.id,
    origemExecucaoId: e.id,
    chamadaId: newId('ch'),
    execucaoId: null,
    conversaId: e.conversaId,
    pedido: request,
    contexto: `The person asked: ${e.pedido.slice(0, 200)}`,
    espera: true,
    estado: 'sent',
    resultado: '',
    erro: null,
    profundidade: 0,
    cadeia: [from.id],
    prazoEm: now() + 30 * MIN,
    criadoEm: now(),
    atualizadoEm: now(),
  }
  delegations.unshift(d)
  notify({ tipo: 'delegacao', delegacao: d })
  save(e, {
    estado: 'waiting',
    passos: [...e.passos, { texto: `Ask ${target.nome}`, estado: 'esperando', em: now() }],
  })
  post(e, from, `I will ask ${target.nome}, who handles this, and continue with the answer.`, [
    { tipo: 'delegation', delegacaoId: d.id },
  ])
  setState(from, 'working', `Waiting on ${target.nome}`)
  const x = createRun({
    agenteId: target.id,
    conversaId: e.conversaId,
    pedido: `${from.nome} asked: ${request}`,
    titulo: `Request from ${from.nome}`,
  })
  x.delegacaoId = d.id
  Object.assign(d, { execucaoId: x.id })
  notify({ tipo: 'execucao', execucao: x })
  const end = await new Promise<Delegation>((r) => {
    delegationWaits.set(d.id, r)
    exec(x)
  })
  delegationWaits.delete(d.id)
  if (stopped.has(e.id)) return
  save(e, {
    estado: 'running',
    passos: e.passos.map((p) =>
      p.estado === 'esperando' ? { ...p, estado: end.estado === 'completed' ? 'feito' : 'falhou' } : p,
    ),
  })
  setState(from, 'thinking', e.titulo)
  await wait(900)
  finish(
    e,
    from,
    end.estado === 'completed'
      ? `${target.nome} replied. In short: ${end.resultado.split('\n')[0]?.slice(0, 240) ?? ''}`
      : `${target.nome} could not do it (${end.erro ?? end.estado}). Want me to try another way?`,
    [],
  )
}

function demoDelegationMark(e: Run, state: 'working' | 'needs_info') {
  const d = delegations.find((x) => x.id === e.delegacaoId)
  if (!d || !OPEN_DELEGATION.includes(d.estado)) return
  Object.assign(d, { estado: state, atualizadoEm: now() })
  notify({ tipo: 'delegacao', delegacao: d })
}

export function closeDemoDelegation(e: Run, state: 'completed' | 'failed' | 'canceled', text: string) {
  const d = delegations.find((x) => x.id === e.delegacaoId)
  if (!d || !OPEN_DELEGATION.includes(d.estado)) return
  Object.assign(
    d,
    state === 'completed' ? { estado: state, resultado: text } : { estado: state, erro: text },
    {
      atualizadoEm: now(),
    },
  )
  notify({ tipo: 'delegacao', delegacao: d })
  delegationWaits.get(d.id)?.(d)
}

export const hour = (t: number) =>
  new Date(t).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
