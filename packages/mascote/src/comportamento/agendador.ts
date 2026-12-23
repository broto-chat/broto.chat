import { GESTOS_VIVO } from '@broto/tipos'
import { abaVisivelPadrao, movimentoReduzidoPadrao } from './ambiente'
import { duracaoReacao, intervaloMs, sorteia, type Temperamento } from './temperamento'

export interface EstadoBroto {
  congelado: boolean
  foraDaTela: boolean
  tamanho: number
  ocupado: boolean
  dormindo?: boolean
  esperando?: boolean
  reacaoEventoEm: number
}

export interface AlvoAgendado {
  temperamento: () => Temperamento
  estado: () => EstadoBroto
  gesto: (id: string) => void
}

export interface Relogio {
  agora: () => number
  set: (f: () => void, ms: number) => unknown
  clear: (h: unknown) => void
}

export interface OpcoesAgendador {
  relogio?: Relogio
  aleatorio?: () => number
  movimentoReduzido?: () => boolean
  abaVisivel?: () => boolean
  hora?: () => number
  maxJuntos?: number
}

export const ATRASO_INICIAL_MAX_MS = 6000
export const MAX_JUNTOS = 2
export const TAMANHO_MIN = 24
export const JANELA_EVENTO_MS = 4000
const TENTA_DE_NOVO_MS = 1500

const RELOGIO_REAL: Relogio = {
  agora: () => Date.now(),
  set: (f, ms) => setTimeout(f, ms),
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
}

const GESTOS_DE_SONO = new Set(['boceja', 'cochila'])
const ehMadrugada = (hora: number) => hora >= 0 && hora < 6
export function fatorHora(hora: number, id: string): number {
  return ehMadrugada(hora) && GESTOS_DE_SONO.has(id) ? 2.5 : 1
}

export function comHora(t: Temperamento, hora: number): Temperamento {
  const ociosas: Record<string, number> = { ...t.ociosas }
  for (const id of Object.keys(ociosas)) ociosas[id] = (ociosas[id] ?? 0) * fatorHora(hora, id)
  if (ehMadrugada(hora)) for (const id of GESTOS_DE_SONO) ociosas[id] ??= 0.5
  return { ...t, ociosas }
}

export const GESTO_OCUPADO = GESTOS_VIVO.trabalhando.enquanto as string
export const GESTO_ESPERANDO = GESTOS_VIVO.pedido.enquanto as string
export const GESTO_DORMINDO = GESTOS_VIVO.dormindo.enquanto as string
export const OCUPADO_MIN_MS = 20000
export const OCUPADO_MAX_MS = 40000
export const DORMINDO_MS = 60000

export function motivoNaoReagir(
  e: EstadoBroto,
  agora: number,
  global: { movimentoReduzido: boolean; abaVisivel: boolean },
): string | null {
  if (global.movimentoReduzido) return 'movimento-reduzido'
  if (!global.abaVisivel) return 'aba-escondida'
  if (e.congelado) return 'congelado'
  if (e.foraDaTela) return 'fora-da-tela'
  if (e.tamanho < TAMANHO_MIN) return 'pequeno'
  if (agora - e.reacaoEventoEm < JANELA_EVENTO_MS) return 'reacao-recente'
  return null
}

export function criarAgendador(op: OpcoesAgendador = {}) {
  const relogio = op.relogio ?? RELOGIO_REAL
  const aleatorio = op.aleatorio ?? Math.random
  const movimentoReduzido = op.movimentoReduzido ?? movimentoReduzidoPadrao
  const abaVisivel = op.abaVisivel ?? abaVisivelPadrao
  const hora = op.hora ?? (() => new Date().getHours())
  const max = op.maxJuntos ?? MAX_JUNTOS

  const emGesto = new Set<symbol>()
  const registros = new Map<symbol, { timer: unknown; ultimas: string[]; fim: unknown }>()

  function agenda(chave: symbol, alvo: AlvoAgendado, ms: number) {
    const r = registros.get(chave)
    if (!r) return
    r.timer = relogio.set(() => dispara(chave, alvo), ms)
  }

  function intervalo(alvo: AlvoAgendado) {
    const e = alvo.estado()
    if (e.ocupado || e.esperando) return OCUPADO_MIN_MS + aleatorio() * (OCUPADO_MAX_MS - OCUPADO_MIN_MS)
    if (e.dormindo) return DORMINDO_MS * (1 + aleatorio())
    return Math.max(1000, intervaloMs(alvo.temperamento(), aleatorio))
  }

  function dispara(chave: symbol, alvo: AlvoAgendado) {
    const r = registros.get(chave)
    if (!r) return
    const motivo = motivoNaoReagir(alvo.estado(), relogio.agora(), {
      movimentoReduzido: movimentoReduzido(),
      abaVisivel: abaVisivel(),
    })
    if (motivo) return agenda(chave, alvo, TENTA_DE_NOVO_MS + aleatorio() * 1000)
    if (emGesto.size >= max) return agenda(chave, alvo, 1000 + aleatorio() * 2000)
    const e = alvo.estado()
    const t = comHora(alvo.temperamento(), hora())
    const id = e.esperando
      ? GESTO_ESPERANDO
      : e.dormindo
        ? GESTO_DORMINDO
        : e.ocupado
          ? GESTO_OCUPADO
          : sorteia(t, r.ultimas, aleatorio)
    r.ultimas = [...r.ultimas, id].slice(-2)
    const dur = duracaoReacao(id)
    emGesto.add(chave)
    alvo.gesto(id)
    r.fim = relogio.set(() => emGesto.delete(chave), dur)
    agenda(chave, alvo, dur + intervalo(alvo))
  }

  return {
    registra(alvo: AlvoAgendado): () => void {
      const chave = Symbol('broto')
      registros.set(chave, { timer: undefined, ultimas: [], fim: undefined })
      agenda(chave, alvo, aleatorio() * ATRASO_INICIAL_MAX_MS)
      return () => {
        const r = registros.get(chave)
        if (!r) return
        relogio.clear(r.timer)
        relogio.clear(r.fim)
        emGesto.delete(chave)
        registros.delete(chave)
      }
    },
    juntos: () => emGesto.size,
    tamanho: () => registros.size,
  }
}

export type Agendador = ReturnType<typeof criarAgendador>
