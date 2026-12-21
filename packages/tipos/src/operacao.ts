import type { Agente, EstadoAgente } from './agente'
import type { Execucao } from './execucao'
import type { Id } from './id'
import type { PrNoPainel } from './prsDoPainel'

export type PrioridadeFila = 'conversa' | 'tarefa' | 'outro'

export function prioridadeDe(
  e: Pick<Execucao, 'conversaId' | 'tarefaId' | 'rotinaId' | 'segundoPlano'>,
): PrioridadeFila {
  if (e.conversaId && !e.tarefaId && !e.rotinaId && !e.segundoPlano) return 'conversa'
  if (e.tarefaId) return 'tarefa'
  return 'outro'
}

const PESO: Record<PrioridadeFila, number> = { conversa: 0, tarefa: 1, outro: 2 }

export interface AgenteNaOperacao {
  id: Id
  nome: string
  cor: string
  estado: EstadoAgente
  atividade: string
  trabalho: { id: Id; titulo: string; desde: number; estado: Execucao['estado'] } | null
  naFila: number
}

export interface ProjetoNaOperacao {
  repositorio: string
  verificacoes: number
  passaram: number
  ultimaEm: number
  portoesQueFalham: { nome: string; vezes: number }[]
  regras: number | null
  regrasNoInicio: number | null
  evolucaoDasRegras: { dia: number; regras: number }[]
}

const DIA_MS = 86_400_000

export function evolucaoDasRegras(pontos: { em: number; regras: number }[]) {
  const ordem = [...pontos].sort((a, b) => a.em - b.em)
  const porDia = new Map<number, number>()
  for (const p of ordem) porDia.set(Math.floor(p.em / DIA_MS) * DIA_MS, p.regras)
  return {
    regras: ordem.at(-1)?.regras ?? null,
    regrasNoInicio: ordem[0]?.regras ?? null,
    evolucaoDasRegras: [...porDia].map(([dia, regras]) => ({ dia, regras })),
  }
}

export interface PainelOperacao {
  capacidade: number
  rodando: number
  naFila: number
  esperando: number
  agentes: AgenteNaOperacao[]
  fila: { id: Id; agenteId: Id; titulo: string; criadoEm: number; prioridade: PrioridadeFila }[]
  dia: { prontas: number; falhas: number; paradas: number; minutosMedio: number | null }
  projetos: ProjetoNaOperacao[]
  prs: PrNoPainel[]
}

export interface DadosOperacao {
  capacidade: number
  agentes: Agente[]
  ativas: Execucao[]
  terminadas: Execucao[]
  verificacoes: { criadoEm: number; dados: Record<string, unknown> }[]
  prs?: PrNoPainel[]
}

const ESTADO_ATIVO: Record<string, number> = { rodando: 0, esperando: 1, na_fila: 2 }

const rodandoEsperandoLivre = (a: AgenteNaOperacao) =>
  a.trabalho ? (ESTADO_ATIVO[a.trabalho.estado] ?? 3) : 3

export function montaOperacao(d: DadosOperacao): PainelOperacao {
  const fila = d.ativas
    .filter((e) => e.estado === 'na_fila')
    .map((e) => ({
      id: e.id,
      agenteId: e.agenteId,
      titulo: e.titulo,
      criadoEm: e.criadoEm,
      prioridade: prioridadeDe(e),
    }))
    .sort((a, b) => PESO[a.prioridade] - PESO[b.prioridade] || a.criadoEm - b.criadoEm)

  const agentes = d.agentes
    .filter((a) => !a.arquivado)
    .map((a): AgenteNaOperacao => {
      const minhas = d.ativas
        .filter((e) => e.agenteId === a.id)
        .sort(
          (x, y) => (ESTADO_ATIVO[x.estado] ?? 9) - (ESTADO_ATIVO[y.estado] ?? 9) || x.criadoEm - y.criadoEm,
        )
      const atual = minhas.find((e) => e.estado !== 'na_fila')
      return {
        id: a.id,
        nome: a.nome,
        cor: a.cor,
        estado: a.estado,
        atividade: a.atividade,
        trabalho: atual
          ? { id: atual.id, titulo: atual.titulo, desde: atual.atualizadoEm, estado: atual.estado }
          : null,
        naFila: minhas.filter((e) => e.estado === 'na_fila').length,
      }
    })
    .sort(
      (x, y) =>
        rodandoEsperandoLivre(x) - rodandoEsperandoLivre(y) ||
        y.naFila - x.naFila ||
        x.nome.localeCompare(y.nome),
    )

  const prontas = d.terminadas.filter((e) => e.estado === 'pronta')
  const duracoes = prontas.map((e) => e.atualizadoEm - e.criadoEm).filter((ms) => ms > 0)
  const minutosMedio = duracoes.length
    ? Math.round(duracoes.reduce((s, x) => s + x, 0) / duracoes.length / 60_000)
    : null

  const porRepo = new Map<
    string,
    Omit<ProjetoNaOperacao, 'regras' | 'regrasNoInicio' | 'evolucaoDasRegras'> & {
      falhas: Map<string, number>
      pontos: { em: number; regras: number }[]
    }
  >()
  for (const v of d.verificacoes) {
    const repositorio = String(v.dados.repositorio ?? '')
    if (!repositorio) continue
    const p = porRepo.get(repositorio) ?? {
      repositorio,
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
    for (const nome of Array.isArray(v.dados.portoesFalhos) ? v.dados.portoesFalhos.map(String) : [])
      p.falhas.set(nome, (p.falhas.get(nome) ?? 0) + 1)
    if (typeof v.dados.regrasNoContrato === 'number')
      p.pontos.push({ em: v.criadoEm, regras: v.dados.regrasNoContrato })
    if (typeof v.dados.regras === 'number' && v.dados.regras > 0)
      p.falhas.set('regras', (p.falhas.get('regras') ?? 0) + 1)
    porRepo.set(repositorio, p)
  }
  const projetos = [...porRepo.values()]
    .map(({ falhas, pontos, ...p }) => ({
      ...p,
      ...evolucaoDasRegras(pontos),
      portoesQueFalham: [...falhas.entries()]
        .map(([nome, vezes]) => ({ nome, vezes }))
        .sort((a, b) => b.vezes - a.vezes)
        .slice(0, 3),
    }))
    .sort((a, b) => b.ultimaEm - a.ultimaEm)

  return {
    capacidade: d.capacidade,
    rodando: d.ativas.filter((e) => e.estado === 'rodando').length,
    naFila: fila.length,
    esperando: d.ativas.filter((e) => e.estado === 'esperando').length,
    agentes,
    fila: fila.slice(0, 50),
    dia: {
      prontas: prontas.length,
      falhas: d.terminadas.filter((e) => e.estado === 'falhou').length,
      paradas: d.terminadas.filter((e) => e.estado === 'parada').length,
      minutosMedio,
    },
    projetos,
    prs: d.prs ?? [],
  }
}
