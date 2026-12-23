import { REACOES } from '../motor/reacoes'
import { movimentoReduzidoPadrao } from './ambiente'
import { type Temperamento, trocaReacao } from './temperamento'

export type Prioridade = 'evento' | 'ponteiro' | 'ocioso'
const PESO: Record<Prioridade, number> = { ocioso: 0, ponteiro: 1, evento: 2 }

export const MESMA_REACAO_MS = 8000
export const ENTRE_EVENTOS_MS = 1500

export interface InfoReacao {
  id: string
  grupo: string
  duracao: number
}

export interface AlvoReacao {
  el: unknown
  toca: (id: string) => unknown
  temperamento?: () => Temperamento | undefined
}

export interface OpcoesReage {
  prioridade?: Prioridade
  so?: unknown
  daPessoa?: boolean
}

export interface OpcoesReator {
  agora?: () => number
  aleatorio?: () => number
  catalogo?: () => readonly InfoReacao[]
  movimentoReduzido?: () => boolean
  set?: (f: () => void, ms: number) => unknown
  clear?: (h: unknown) => void
}

const GRUPOS_COM_MOVIMENTO_REDUZIDO = new Set(['olhar', 'plataforma'])

interface Agente {
  alvos: Map<AlvoReacao, { peso: number; ate: number }>
  porReacao: Map<string, number>
  ultimoEvento: number
  reacaoDaPessoaSeguraEventosAte: number
  pendente?: { reacao: string; opcoes: OpcoesReage; timer: unknown }
}

export function criarReator(op: OpcoesReator = {}) {
  const agora = op.agora ?? (() => Date.now())
  const aleatorio = op.aleatorio ?? Math.random
  const set = op.set ?? ((f, ms) => setTimeout(f, ms))
  const clear = op.clear ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>))
  const movimentoReduzido = op.movimentoReduzido ?? movimentoReduzidoPadrao
  const catalogo =
    op.catalogo ??
    (() =>
      REACOES.map(({ id, nome, grupo, quando, duracao, segue }) => ({
        id,
        nome,
        grupo,
        quando,
        duracao,
        segue: !!segue,
      })) as readonly InfoReacao[])

  const agentes = new Map<string, Agente>()

  function agente(id: string): Agente {
    let a = agentes.get(id)
    if (!a) {
      a = {
        alvos: new Map(),
        porReacao: new Map(),
        ultimoEvento: Number.NEGATIVE_INFINITY,
        reacaoDaPessoaSeguraEventosAte: 0,
      }
      agentes.set(id, a)
    }
    return a
  }

  function aplica(agenteId: string, reacao: string, opcoes: OpcoesReage, semJanela: boolean): boolean {
    const a = agentes.get(agenteId)
    if (!a || a.alvos.size === 0) return false
    const prioridade = opcoes.prioridade ?? 'evento'
    const daPessoa = opcoes.daPessoa === true
    const t0 = agora()
    const sorteio = aleatorio()
    let tocou = false
    const tocadasNestaChamada: [string, Prioridade][] = []
    for (const [alvo, estado] of a.alvos) {
      if (opcoes.so && alvo.el !== opcoes.so) continue
      const id = trocaReacao(alvo.temperamento?.() ?? vazio, reacao, () => sorteio)
      const info = catalogo().find((r) => r.id === id)
      if (!info) {
        alvo.toca(id)
        tocou = true
        continue
      }
      if (movimentoReduzido() && (prioridade === 'ocioso' || !GRUPOS_COM_MOVIMENTO_REDUZIDO.has(info.grupo)))
        continue
      const janela = semJanela ? 0 : ENTRE_EVENTOS_MS - (t0 - a.ultimoEvento)
      const espera = Math.max(janela, a.reacaoDaPessoaSeguraEventosAte - t0)
      if (!daPessoa && prioridade === 'evento' && espera > 0) {
        if (a.pendente) clear(a.pendente.timer)
        const pendente = { reacao, opcoes, timer: undefined as unknown }
        pendente.timer = set(() => {
          if (a.pendente === pendente) a.pendente = undefined
          aplica(agenteId, reacao, opcoes, true)
        }, espera)
        a.pendente = pendente
        return false
      }
      const ultima = a.porReacao.get(id)
      if (ultima !== undefined && t0 - ultima < MESMA_REACAO_MS) continue
      if (estado.ate > t0 && PESO[prioridade] < estado.peso) continue
      alvo.toca(id)
      estado.peso = PESO[prioridade]
      estado.ate = t0 + info.duracao * 1000
      tocadasNestaChamada.push([id, prioridade])
      if (daPessoa)
        a.reacaoDaPessoaSeguraEventosAte = Math.max(
          a.reacaoDaPessoaSeguraEventosAte,
          t0 + info.duracao * 1000,
        )
      tocou = true
    }
    for (const [id, p] of tocadasNestaChamada) {
      a.porReacao.set(id, t0)
      if (p === 'evento') a.ultimoEvento = t0
    }
    return tocou
  }

  return {
    registra(agenteId: string, alvo: AlvoReacao): () => void {
      const a = agente(agenteId)
      a.alvos.set(alvo, { peso: 0, ate: 0 })
      return () => {
        a.alvos.delete(alvo)
        if (a.alvos.size === 0) {
          if (a.pendente) clear(a.pendente.timer)
          agentes.delete(agenteId)
        }
      }
    },
    reage(agenteId: string, reacao: string, opcoes: OpcoesReage = {}): boolean {
      return aplica(agenteId, reacao, opcoes, false)
    },
    ultimoEvento: (agenteId: string) => agentes.get(agenteId)?.ultimoEvento ?? Number.NEGATIVE_INFINITY,
  }
}

const vazio: Temperamento = {
  intervalo: [10, 20],
  ociosas: {},
  ponteiro: 0,
  jeitoPonteiro: 'segue-ponteiro',
  troca: {},
}

export type Reator = ReturnType<typeof criarReator>
