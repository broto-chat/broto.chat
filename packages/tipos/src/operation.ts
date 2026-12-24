import type { Agent, AgentState } from './agent'
import type { Id } from './id'
import type { PanelPr } from './panelPrs'
import type { Run } from './run'

export type QueuePriority = 'conversa' | 'tarefa' | 'outro'

export function priorityOf(
  e: Pick<Run, 'conversaId' | 'tarefaId' | 'rotinaId' | 'segundoPlano'>,
): QueuePriority {
  if (e.conversaId && !e.tarefaId && !e.rotinaId && !e.segundoPlano) return 'conversa'
  if (e.tarefaId) return 'tarefa'
  return 'outro'
}

const WEIGHT: Record<QueuePriority, number> = { conversa: 0, tarefa: 1, outro: 2 }

export interface OperationAgent {
  id: Id
  nome: string
  cor: string
  estado: AgentState
  atividade: string
  trabalho: { id: Id; titulo: string; desde: number; estado: Run['estado'] } | null
  naFila: number
}

export interface OperationProject {
  repositorio: string
  verificacoes: number
  passaram: number
  ultimaEm: number
  portoesQueFalham: { nome: string; vezes: number }[]
  regras: number | null
  regrasNoInicio: number | null
  evolucaoDasRegras: { dia: number; regras: number }[]
}

const DAY_MS = 86_400_000

export function ruleEvolution(points: { em: number; regras: number }[]) {
  const order = [...points].sort((a, b) => a.em - b.em)
  const byDay = new Map<number, number>()
  for (const p of order) byDay.set(Math.floor(p.em / DAY_MS) * DAY_MS, p.regras)
  return {
    regras: order.at(-1)?.regras ?? null,
    regrasNoInicio: order[0]?.regras ?? null,
    evolucaoDasRegras: [...byDay].map(([day, rules]) => ({ dia: day, regras: rules })),
  }
}

export interface OperationPanel {
  capacidade: number
  rodando: number
  naFila: number
  esperando: number
  agentes: OperationAgent[]
  fila: { id: Id; agenteId: Id; titulo: string; criadoEm: number; prioridade: QueuePriority }[]
  dia: { prontas: number; falhas: number; paradas: number; minutosMedio: number | null }
  projetos: OperationProject[]
  prs: PanelPr[]
}

export interface OperationData {
  capacidade: number
  agentes: Agent[]
  ativas: Run[]
  terminadas: Run[]
  verificacoes: { criadoEm: number; dados: Record<string, unknown> }[]
  prs?: PanelPr[]
}

const ACTIVE_STATE: Record<string, number> = { running: 0, waiting: 1, queued: 2 }

const runningWaitingFree = (a: OperationAgent) => (a.trabalho ? (ACTIVE_STATE[a.trabalho.estado] ?? 3) : 3)

export function buildOperation(d: OperationData): OperationPanel {
  const queue = d.ativas
    .filter((e) => e.estado === 'queued')
    .map((e) => ({
      id: e.id,
      agenteId: e.agenteId,
      titulo: e.titulo,
      criadoEm: e.criadoEm,
      prioridade: priorityOf(e),
    }))
    .sort((a, b) => WEIGHT[a.prioridade] - WEIGHT[b.prioridade] || a.criadoEm - b.criadoEm)

  const agents = d.agentes
    .filter((a) => !a.arquivado)
    .map((a): OperationAgent => {
      const my = d.ativas
        .filter((e) => e.agenteId === a.id)
        .sort(
          (x, y) => (ACTIVE_STATE[x.estado] ?? 9) - (ACTIVE_STATE[y.estado] ?? 9) || x.criadoEm - y.criadoEm,
        )
      const current = my.find((e) => e.estado !== 'queued')
      return {
        id: a.id,
        nome: a.nome,
        cor: a.cor,
        estado: a.estado,
        atividade: a.atividade,
        trabalho: current
          ? { id: current.id, titulo: current.titulo, desde: current.atualizadoEm, estado: current.estado }
          : null,
        naFila: my.filter((e) => e.estado === 'queued').length,
      }
    })
    .sort(
      (x, y) =>
        runningWaitingFree(x) - runningWaitingFree(y) || y.naFila - x.naFila || x.nome.localeCompare(y.nome),
    )

  const ready = d.terminadas.filter((e) => e.estado === 'ready')
  const durations = ready.map((e) => e.atualizadoEm - e.criadoEm).filter((ms) => ms > 0)
  const mediumMinutes = durations.length
    ? Math.round(durations.reduce((s, x) => s + x, 0) / durations.length / 60_000)
    : null

  const byRepo = new Map<
    string,
    Omit<OperationProject, 'regras' | 'regrasNoInicio' | 'evolucaoDasRegras'> & {
      falhas: Map<string, number>
      pontos: { em: number; regras: number }[]
    }
  >()
  for (const v of d.verificacoes) {
    const repository = String(v.dados.repositorio ?? '')
    if (!repository) continue
    const p = byRepo.get(repository) ?? {
      repositorio: repository,
      verificacoes: 0,
      passaram: 0,
      ultimaEm: 0,
      portoesQueFalham: [],
      falhas: new Map<string, number>(),
      pontos: [],
    }
    p.verificacoes++
    if (v.dados.ok === true) p.passaram++
    p.ultimaEm = Math.max(p.ultimaEm, v.criadoEm)
    for (const name of Array.isArray(v.dados.portoesFalhos) ? v.dados.portoesFalhos.map(String) : [])
      p.falhas.set(name, (p.falhas.get(name) ?? 0) + 1)
    if (typeof v.dados.regrasNoContrato === 'number')
      p.pontos.push({ em: v.criadoEm, regras: v.dados.regrasNoContrato })
    if (typeof v.dados.regras === 'number' && v.dados.regras > 0)
      p.falhas.set('regras', (p.falhas.get('regras') ?? 0) + 1)
    byRepo.set(repository, p)
  }
  const projects = [...byRepo.values()]
    .map(({ falhas, pontos, ...p }) => ({
      ...p,
      ...ruleEvolution(pontos),
      portoesQueFalham: [...falhas.entries()]
        .map(([name, times]) => ({ nome: name, vezes: times }))
        .sort((a, b) => b.vezes - a.vezes)
        .slice(0, 3),
    }))
    .sort((a, b) => b.ultimaEm - a.ultimaEm)

  return {
    capacidade: d.capacidade,
    rodando: d.ativas.filter((e) => e.estado === 'running').length,
    naFila: queue.length,
    esperando: d.ativas.filter((e) => e.estado === 'waiting').length,
    agentes: agents,
    fila: queue.slice(0, 50),
    dia: {
      prontas: ready.length,
      falhas: d.terminadas.filter((e) => e.estado === 'failed').length,
      paradas: d.terminadas.filter((e) => e.estado === 'stopped').length,
      minutosMedio: mediumMinutes,
    },
    projetos: projects,
    prs: d.prs ?? [],
  }
}
