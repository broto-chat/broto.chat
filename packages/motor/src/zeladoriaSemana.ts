import { type AchadoZeladoria, type Evento, espacoLegivel, type Tarefa } from '@broto/tipos'

const DIA = 24 * 60 * 60_000

export const RESUMO_A_CADA_MS = 7 * DIA
export const CANDIDATAS_DESDE_MS = 30 * DIA
export const MAX_CANDIDATAS = 30

export const SISTEMA_SUBSTITUIDA = [
  'You check whether a stalled task of a team was replaced by another task on the same board.',
  'Replaced means another task does the same work, or the work changed course and continued in it.',
  'Similar subject is not enough. When in doubt, answer that it was not replaced.',
  'Answer with JSON only, no text around it: {"substituidaPor": 14, "porque": "short sentence"} or {"substituidaPor": null, "porque": ""}.',
].join(' ')

type TarefaResumida = Pick<
  Tarefa,
  'numero' | 'titulo' | 'descricao' | 'estado' | 'arquivada' | 'criadoEm' | 'atualizadoEm'
>

export function candidatasASubstituta(
  parada: Pick<Tarefa, 'id' | 'criadoEm'>,
  tarefas: (TarefaResumida & { id: string })[],
  agora: number,
) {
  return tarefas
    .filter(
      (t) =>
        t.id !== parada.id &&
        t.criadoEm >= parada.criadoEm - DIA &&
        agora - t.atualizadoEm <= CANDIDATAS_DESDE_MS,
    )
    .sort((x, y) => y.atualizadoEm - x.atualizadoEm)
    .slice(0, MAX_CANDIDATAS)
}

const linhaDaTarefa = (t: TarefaResumida) =>
  `#${t.numero} [${t.arquivada ? 'archived' : t.estado}] ${t.titulo.slice(0, 120)}${
    t.descricao.trim() ? `: ${t.descricao.trim().replace(/\s+/g, ' ').slice(0, 200)}` : ''
  }`

export function pedidoDeJulgamento(
  parada: TarefaResumida & Pick<Tarefa, 'progresso'>,
  candidatas: TarefaResumida[],
) {
  const ultimo = parada.progresso.at(-1)?.texto
  const sobreAParada = [`Stalled task: ${linhaDaTarefa(parada)}`]
  if (ultimo) sobreAParada.push(`Last journal entry: ${ultimo.slice(0, 300)}`)
  return [
    ...sobreAParada,
    '',
    'Other tasks on the board, created after it:',
    ...candidatas.map(linhaDaTarefa),
  ].join('\n')
}

export interface Julgamento {
  substituidaPor: number
  porque: string
}

export function leJulgamento(resposta: string, numeros: number[]): Julgamento | null {
  const json = resposta.match(/\{[\s\S]*\}/)?.[0]
  if (!json) return null
  try {
    const bruto = JSON.parse(json) as { substituidaPor?: unknown; porque?: unknown }
    const n = bruto.substituidaPor
    if (typeof n !== 'number' || !numeros.includes(n)) return null
    const porque =
      typeof bruto.porque === 'string' ? bruto.porque.trim().replace(/\s+/g, ' ').slice(0, 200) : ''
    return { substituidaPor: n, porque }
  } catch {
    return null
  }
}

const lista = (v: unknown) => (Array.isArray(v) ? v.length : 0)

export function resumoDaSemana(
  eventos: Pick<Evento, 'tipo' | 'dados'>[],
  abertos: Pick<AchadoZeladoria, 'estado'>[],
) {
  let copias = 0
  let ramos = 0
  let clones = 0
  let clonesKb = 0
  let pastas = 0
  const decisoes = { continuar: 0, descontinuar: 0, depois: 0 }
  for (const e of eventos) {
    const d = (e.dados ?? {}) as Record<string, unknown>
    if (e.tipo === 'zeladoria.limpeza') {
      copias += lista(d.removidas) + lista(d.guardadas)
      ramos += lista(d.ramos)
      const cs = Array.isArray(d.clones) ? (d.clones as { kb?: unknown }[]) : []
      clones += cs.length
      clonesKb += cs.reduce((t, c) => t + (typeof c.kb === 'number' ? c.kb : 0), 0)
    }
    if (e.tipo === 'zeladoria.pasta_apagada') pastas += lista(d.agentes)
    if (e.tipo === 'zeladoria.decisao' && typeof d.decisao === 'string' && d.decisao in decisoes)
      decisoes[d.decisao as keyof typeof decisoes]++
  }
  const limpou = [
    copias ? `${copias} work copy(ies)` : '',
    ramos ? `${ramos} branch(es) already on the remote` : '',
    clones ? `${clones} unused clone(s) (${espacoLegivel(clonesKb)})` : '',
    pastas ? `the folder of ${pastas} archived agent(s)` : '',
  ].filter(Boolean)
  const decidiu = [
    decisoes.continuar ? `${decisoes.continuar} to continue` : '',
    decisoes.descontinuar ? `${decisoes.descontinuar} discontinued` : '',
    decisoes.depois ? `${decisoes.depois} for later` : '',
  ].filter(Boolean)
  const esperando = abertos.filter((a) => a.estado === 'perguntado' || a.estado === 'aberto').length
  const comAgentes = abertos.filter((a) => a.estado === 'cutucado').length
  if (!limpou.length && !decidiu.length && !esperando && !comAgentes) return null
  return [
    'The organization week:',
    limpou.length ? `- Cleaned on my own: ${limpou.join(', ')}.` : '- Nothing needed cleaning.',
    decidiu.length ? `- Team decisions: ${decidiu.join(', ')}.` : '',
    esperando || comAgentes
      ? `- Open: ${esperando} waiting for a decision, ${comAgentes} with the agents.`
      : '- Nothing open.',
    'The details are in Work › Organization.',
  ]
    .filter(Boolean)
    .join('\n')
}
