import { createReactor, createScheduler, type ReactOptions, temperament } from '@broto/mascot/comportamento'
import {
  type AgentState,
  BROTO_HATS,
  BROTO_STATE,
  brotoLabel,
  entryGesture,
  livingState,
  SLEEP_AFTER_MS,
  stateExpression,
} from '@broto/types'
import { createContext, useContext, useRef, useState, useSyncExternalStore } from 'react'
import type { BrotoPetElement } from '../broto.d'
import { useVisivel } from '../ganchos/dom'
import { useEvento } from '../ganchos/evento'
import {
  useEntregaElemento,
  useGestosDoMascote,
  useReacaoPedida,
  useReacoesDoMascote,
  useVagaDoMascote,
} from '../ganchos/mascote'
import { useDepois } from '../ganchos/tempo'
import { criarOrcamento } from './orcamentoBroto'

export const ChapeuDoAgente = createContext<(agenteId: string | undefined) => string | undefined>(
  () => undefined,
)

const reator = createReactor()
const orcamento = criarOrcamento()
const agendador = createScheduler()

export function reage(agenteId: string, reacao: string, opcoes?: ReactOptions) {
  return reator.reage(agenteId, reacao, opcoes)
}

export const ACORDADO_MS = 15000
const acordados = new Map<string, ReturnType<typeof setTimeout>>()
const ouvemAcordar = new Set<() => void>()
const avisaAcordar = () => {
  for (const f of ouvemAcordar) f()
}

export function acorda(agenteId: string): boolean {
  const antes = acordados.get(agenteId)
  if (antes !== undefined) clearTimeout(antes)
  acordados.set(
    agenteId,
    setTimeout(() => {
      acordados.delete(agenteId)
      avisaAcordar()
    }, ACORDADO_MS),
  )
  if (antes === undefined) avisaAcordar()
  return antes === undefined
}

function useAcordado(agenteId: string | undefined) {
  return useSyncExternalStore(
    (f) => {
      ouvemAcordar.add(f)
      return () => ouvemAcordar.delete(f)
    },
    () => (agenteId ? acordados.has(agenteId) : false),
    () => false,
  )
}

const BRAVO_CLIQUES = 3
const BRAVO_JANELA_MS = 1000
let chegou = false

const vivos = new Set<{ agenteId: string; el: HTMLElement | null }>()
const VOLTA_LONGA_MS = 30 * 60 * 1000
let ociosoDesde = 0

function espreguica() {
  const lista = [...vivos].filter((v) => v.el)
  for (let i = 0; i < 2 && lista.length; i++) {
    const v = lista.splice(Math.floor(Math.random() * lista.length), 1)[0]
    if (v) reage(v.agenteId, 'espreguica', { prioridade: 'ocioso', so: v.el })
  }
}

export function espiadinha(origem: string) {
  const vh = typeof innerHeight === 'number' ? innerHeight : 0
  const vw = typeof innerWidth === 'number' ? innerWidth : 0
  const porAgente = new Map<string, HTMLElement>()
  for (const v of vivos) {
    if (v.agenteId === origem || !v.el || !v.el.isConnected || porAgente.has(v.agenteId)) continue
    const r = v.el.getBoundingClientRect()
    if (r.width > 0 && r.bottom > 0 && r.right > 0 && r.top < vh && r.left < vw)
      porAgente.set(v.agenteId, v.el)
  }
  const lista = [...porAgente]
  for (let i = 0; i < 2 && lista.length; i++) {
    const [id, el] = lista.splice(Math.floor(Math.random() * lista.length), 1)[0] as [string, HTMLElement]
    reage(id, 'espiadinha', { prioridade: 'ocioso', so: el })
  }
}

const OCIOSO_MS = 20000
let ocioso = false
let dorme = false
let relogioOcioso: ReturnType<typeof setTimeout> | undefined
let relogioSono: ReturnType<typeof setTimeout> | undefined
const assinantes = new Set<() => void>()

function mudaSono(v: boolean) {
  if (dorme === v) return
  dorme = v
  for (const f of assinantes) f()
}

function muda(v: boolean) {
  if (ocioso === v) return
  ocioso = v
  if (v) ociosoDesde = Date.now()
  else if (ociosoDesde && Date.now() - ociosoDesde > VOLTA_LONGA_MS) setTimeout(espreguica, 400)
  for (const f of assinantes) f()
}

function atividade() {
  muda(false)
  mudaSono(false)
  clearTimeout(relogioOcioso)
  clearTimeout(relogioSono)
  relogioOcioso = setTimeout(() => muda(true), OCIOSO_MS)
  relogioSono = setTimeout(() => mudaSono(true), SLEEP_AFTER_MS)
}

function assina(f: () => void) {
  if (assinantes.size === 0 && typeof window !== 'undefined') {
    for (const e of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'focus'])
      window.addEventListener(e, atividade, { passive: true })
    atividade()
  }
  assinantes.add(f)
  return () => {
    assinantes.delete(f)
    if (assinantes.size === 0 && typeof window !== 'undefined') {
      for (const e of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'focus'])
        window.removeEventListener(e, atividade)
      clearTimeout(relogioOcioso)
      clearTimeout(relogioSono)
      ocioso = false
      dorme = false
    }
  }
}

function useOcioso() {
  return useSyncExternalStore(
    assina,
    () => ocioso,
    () => false,
  )
}

function useSono() {
  return useSyncExternalStore(
    assina,
    () => dorme,
    () => false,
  )
}

export function Broto({
  cor = 'ouro',
  estado: estadoDoAgente = 'idle',
  tamanho = 28,
  seguir = false,
  expressao,
  olhar,
  interativo = false,
  agenteId,
  reacao,
  chapeu,
  nome,
  aoMontar,
}: {
  cor?: string
  estado?: AgentState
  tamanho?: number
  seguir?: boolean
  expressao?: string | undefined
  olhar?: string | undefined
  interativo?: boolean
  agenteId?: string | undefined
  reacao?: string | undefined
  chapeu?: string | undefined
  nome?: string | undefined
  aoMontar?: (el: BrotoPetElement | null) => void
}) {
  const ref = useRef<BrotoPetElement>(null)
  const chapeuDoAgente = useContext(ChapeuDoAgente)(agenteId)
  const idChapeu = chapeu ?? chapeuDoAgente ?? 'nenhum'
  const acessorio = (BROTO_HATS as readonly string[]).includes(idChapeu) ? idChapeu : 'nenhum'
  const caixa = useRef<HTMLSpanElement>(null)
  const acordado = useAcordado(agenteId)
  const sono = useSono()
  const base = acordado && estadoDoAgente === 'sleeping' ? 'idle' : estadoDoAgente
  const vivo = livingState({
    estado: base,
    paradoHaMs: sono && agenteId && !interativo ? SLEEP_AFTER_MS : 0,
  })
  const doSono = vivo === 'sleeping' && base === 'idle'
  const estado: AgentState = doSono ? 'sleeping' : base
  const expressaoFinal = agenteId && vivo !== 'idle' ? stateExpression(vivo) : expressao
  const ocioso = useOcioso() && (base === 'idle' || doSono) && !interativo
  const foraDaTela = useRef(false)
  const visivel = useVisivel(caixa, true, (v) => {
    foraDaTela.current = !v
  })
  const [temVez, setTemVez] = useState(false)
  const [reagindo, setReagindo] = useState(0)
  const pendente = useRef<string | null>(null)
  const congela = ocioso || !temVez
  const ocupado = estado === 'thinking' || estado === 'working'
  const pedido = { visivel: visivel && !ocioso, interativo, reagindo: reagindo > 0, ocupado, tamanho }
  useVagaDoMascote(orcamento, pedido, setTemVez)
  useDepois(() => setReagindo(0), reagindo ? 3000 : null, [reagindo])
  useDepois(
    () => {
      const r = pendente.current
      pendente.current = null
      if (r) ref.current?.reage?.(r)
    },
    congela ? null : 120,
    [congela],
  )
  const dados = useRef({ estado, tamanho, congela, expressao })
  dados.current = { estado, tamanho, congela, expressao }

  useEntregaElemento(ref, aoMontar)
  useReacoesDoMascote(reator, agenteId, (id) => ({
    el: caixa.current,
    toca: (r: string) => {
      setReagindo(Date.now())
      if (dados.current.congela) {
        pendente.current = r
        return true
      }
      return ref.current?.reage?.(r)
    },
    temperamento: () => temperament(id, dados.current.expressao),
  }))
  const comGestos = agenteId && tamanho >= 24 && !congela ? agenteId : null
  useGestosDoMascote(
    agendador,
    vivos,
    comGestos
      ? () => ({
          vivo: { agenteId: comGestos, el: caixa.current },
          alvo: {
            temperamento: () => temperament(comGestos, dados.current.expressao),
            estado: () => ({
              congelado: dados.current.congela,
              foraDaTela: foraDaTela.current,
              tamanho: dados.current.tamanho,
              ocupado: dados.current.estado === 'thinking' || dados.current.estado === 'working',
              dormindo: dados.current.estado === 'sleeping',
              esperando: dados.current.estado === 'waiting',
              reacaoEventoEm: reator.ultimoEvento(comGestos),
            }),
            gesto: (id: string) => {
              const e = dados.current.estado
              if (e === 'idle' || e === 'waiting' || e === 'thinking' || e === 'working' || e === 'sleeping')
                reage(comGestos, id, { prioridade: 'ocioso', so: caixa.current })
            },
          },
        })
      : null,
    [agenteId, tamanho, congela],
  )
  const toques = useRef<number[]>([])
  useEvento(
    caixa,
    'broto-toque',
    () => {
      if (!agenteId) return
      const t = Date.now()
      toques.current = [...toques.current.filter((x) => t - x < BRAVO_JANELA_MS), t]
      if (toques.current.length >= BRAVO_CLIQUES) {
        toques.current = []
        reage(agenteId, 'bravo', { prioridade: 'evento', so: caixa.current })
      }
    },
    { ligado: Boolean(agenteId && interativo) },
  )
  useDepois(
    () => {
      if (chegou || !agenteId) return
      chegou = true
      reage(agenteId, 'varre-sala', { prioridade: 'ocioso', so: caixa.current })
    },
    agenteId && interativo && tamanho >= 40 && !chegou ? 900 : null,
    [agenteId, interativo, tamanho],
  )
  useReacaoPedida(
    reacao,
    (r) => {
      setReagindo(Date.now())
      if (!dados.current.congela) return true
      pendente.current = r
      return false
    },
    (r) => ref.current?.reage?.(r),
  )
  useReacaoPedida(
    agenteId && vivo === 'sleeping' ? (entryGesture('sleeping') ?? undefined) : undefined,
    () => !dados.current.congela,
    (r) => ref.current?.reage?.(r),
  )
  return (
    <span
      ref={caixa}
      className={`broto ${interativo ? 'broto-interativo' : ''}`}
      style={{ width: tamanho, height: tamanho }}
      {...(nome ? { role: 'img', 'aria-label': brotoLabel(nome, vivo) } : { 'aria-hidden': true })}
    >
      <broto-pet
        key={congela ? 'congelado' : 'vivo'}
        ref={ref}
        frozen={congela ? 0 : undefined}
        color={cor}
        state={BROTO_STATE[estado] ?? 'idle'}
        size={tamanho}
        follow={seguir || undefined}
        {...(acessorio !== 'nenhum' ? { acessorio } : {})}
        interactive={interativo || undefined}
        {...(expressaoFinal ? { expression: expressaoFinal } : {})}
        {...(olhar ? { look: olhar } : {})}
        {...(agenteId ? { semente: agenteId } : {})}
      />
    </span>
  )
}
