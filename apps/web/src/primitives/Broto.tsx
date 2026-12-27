import { createReactor, createScheduler, type ReactOptions, temperament } from '@broto/mascot/comportamento'
import { type AgentState, BROTO_EXPRESSIONS, BROTO_HATS, BROTO_STATE, EXPRESSION_NAME } from '@broto/types'
import { createContext, useContext, useRef, useState, useSyncExternalStore } from 'react'
import type { BrotoPetElement } from '../broto.d'
import { useVisible } from '../hooks/dom'
import { useEvent } from '../hooks/event'
import {
  useElementDelivery,
  useMascotGestures,
  useMascotReactions,
  useMascotSlot,
  useRequestedReaction,
} from '../hooks/mascot'
import { useAfter } from '../hooks/teamPackage'
import { createBudget } from './brotoBudget'

export const AgentHat = createContext<(agentId: string | undefined) => string | undefined>(() => undefined)

const reactor = createReactor()
const budget = createBudget()
const scheduler = createScheduler()

export function react(agentId: string, reaction: string, options?: ReactOptions) {
  return reactor.reage(agentId, reaction, options)
}

export const AWAKE_MS = 15000
const awake = new Map<string, ReturnType<typeof setTimeout>>()
const listenWake = new Set<() => void>()
const notifyWake = () => {
  for (const f of listenWake) f()
}

export function wake(agentId: string): boolean {
  const before = awake.get(agentId)
  if (before !== undefined) clearTimeout(before)
  awake.set(
    agentId,
    setTimeout(() => {
      awake.delete(agentId)
      notifyWake()
    }, AWAKE_MS),
  )
  if (before === undefined) notifyWake()
  return before === undefined
}

function useAwake(agentId: string | undefined) {
  return useSyncExternalStore(
    (f) => {
      listenWake.add(f)
      return () => listenWake.delete(f)
    },
    () => (agentId ? awake.has(agentId) : false),
    () => false,
  )
}

const BRAVO_CLICKS = 3
const BRAVO_WINDOW_MS = 1000
let reached = false

const alive = new Set<{ agenteId: string; el: HTMLElement | null }>()
const LONG_ROLLBACK_MS = 30 * 60 * 1000
let idleSince = 0

function stretch() {
  const list = [...alive].filter((v) => v.el)
  for (let i = 0; i < 2 && list.length; i++) {
    const v = list.splice(Math.floor(Math.random() * list.length), 1)[0]
    if (v) react(v.agenteId, 'espreguica', { prioridade: 'ocioso', so: v.el })
  }
}

export function peek(origin: string) {
  const vh = typeof innerHeight === 'number' ? innerHeight : 0
  const vw = typeof innerWidth === 'number' ? innerWidth : 0
  const byAgent = new Map<string, HTMLElement>()
  for (const v of alive) {
    if (v.agenteId === origin || !v.el || !v.el.isConnected || byAgent.has(v.agenteId)) continue
    const r = v.el.getBoundingClientRect()
    if (r.width > 0 && r.bottom > 0 && r.right > 0 && r.top < vh && r.left < vw) byAgent.set(v.agenteId, v.el)
  }
  const list = [...byAgent]
  for (let i = 0; i < 2 && list.length; i++) {
    const [id, el] = list.splice(Math.floor(Math.random() * list.length), 1)[0] as [string, HTMLElement]
    react(id, 'espiadinha', { prioridade: 'ocioso', so: el })
  }
}

const IDLE_MS = 20000
let idle = false
let idleClock: ReturnType<typeof setTimeout> | undefined
const subscribers = new Set<() => void>()

function change(v: boolean) {
  if (idle === v) return
  idle = v
  if (v) idleSince = Date.now()
  else if (idleSince && Date.now() - idleSince > LONG_ROLLBACK_MS) setTimeout(stretch, 400)
  for (const f of subscribers) f()
}

function activity() {
  change(false)
  clearTimeout(idleClock)
  idleClock = setTimeout(() => change(true), IDLE_MS)
}

function sign(f: () => void) {
  if (subscribers.size === 0 && typeof window !== 'undefined') {
    for (const e of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'focus'])
      window.addEventListener(e, activity, { passive: true })
    activity()
  }
  subscribers.add(f)
  return () => {
    subscribers.delete(f)
    if (subscribers.size === 0 && typeof window !== 'undefined') {
      for (const e of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'focus'])
        window.removeEventListener(e, activity)
      clearTimeout(idleClock)
      idle = false
    }
  }
}

function useIdle() {
  return useSyncExternalStore(
    sign,
    () => idle,
    () => false,
  )
}

export function Broto({
  color = 'ouro',
  state: agentState = 'idle',
  size = 28,
  follow = false,
  expression,
  look,
  interactive = false,
  agentId,
  reaction,
  hat,
  onMount,
}: {
  color?: string
  state?: AgentState
  size?: number
  follow?: boolean
  expression?: string | undefined
  look?: string | undefined
  interactive?: boolean
  agentId?: string | undefined
  reaction?: string | undefined
  hat?: string | undefined
  onMount?: (el: BrotoPetElement | null) => void
}) {
  const ref = useRef<BrotoPetElement>(null)
  const agentHat = useContext(AgentHat)(agentId)
  const finalExpression = expression
  const idHat = hat ?? agentHat ?? 'nenhum'
  const accessory = (BROTO_HATS as readonly string[]).includes(idHat) ? idHat : 'nenhum'
  const inbox = useRef<HTMLSpanElement>(null)
  const acordado = useAwake(agentId)
  const state = acordado && agentState === 'sleeping' ? 'idle' : agentState
  const idle = useIdle() && state === 'idle' && !interactive
  const screenOutside = useRef(false)
  const visible = useVisible(inbox, true, (v) => {
    screenOutside.current = !v
  })
  const [hasTurn, setHasTurn] = useState(false)
  const [reacting, setReacting] = useState(0)
  const pending = useRef<string | null>(null)
  const freeze = idle || !hasTurn
  const busy = state === 'thinking' || state === 'working'
  const request = {
    visivel: visible && !idle,
    interativo: interactive,
    reagindo: reacting > 0,
    ocupado: busy,
    tamanho: size,
  }
  useMascotSlot(budget, request, setHasTurn)
  useAfter(() => setReacting(0), reacting ? 3000 : null, [reacting])
  useAfter(
    () => {
      const r = pending.current
      pending.current = null
      if (r) ref.current?.reage?.(r)
    },
    freeze ? null : 120,
    [freeze],
  )
  const data = useRef({ estado: state, tamanho: size, congela: freeze, expressao: finalExpression })
  data.current = { estado: state, tamanho: size, congela: freeze, expressao: finalExpression }
  useElementDelivery(ref, onMount)
  useMascotReactions(reactor, agentId, (id) => ({
    el: inbox.current,
    toca: (r: string) => {
      setReacting(Date.now())
      if (data.current.congela) {
        pending.current = r
        return true
      }
      return ref.current?.reage?.(r)
    },
    temperamento: () => temperament(id, data.current.expressao),
  }))
  const withGestures = agentId && size >= 24 && !freeze ? agentId : null
  useMascotGestures(
    scheduler,
    alive,
    withGestures
      ? () => ({
          vivo: { agenteId: withGestures, el: inbox.current },
          alvo: {
            temperamento: () => temperament(withGestures, data.current.expressao),
            estado: () => ({
              congelado: data.current.congela,
              foraDaTela: screenOutside.current,
              tamanho: data.current.tamanho,
              ocupado: data.current.estado === 'thinking' || data.current.estado === 'working',
              dormindo: data.current.estado === 'sleeping',
              reacaoEventoEm: reactor.ultimoEvento(withGestures),
            }),
            gesto: (id: string) => {
              const e = data.current.estado
              if (e === 'idle' || e === 'waiting' || e === 'thinking' || e === 'working' || e === 'sleeping')
                react(withGestures, id, { prioridade: 'ocioso', so: inbox.current })
            },
          },
        })
      : null,
    [agentId, size, freeze],
  )
  const touches = useRef<number[]>([])
  useEvent(
    inbox,
    'broto-toque',
    () => {
      if (!agentId) return
      const t = Date.now()
      touches.current = [...touches.current.filter((x) => t - x < BRAVO_WINDOW_MS), t]
      if (touches.current.length >= BRAVO_CLICKS) {
        touches.current = []
        react(agentId, 'bravo', { prioridade: 'evento', so: inbox.current })
      }
    },
    { ligado: Boolean(agentId && interactive) },
  )
  useAfter(
    () => {
      if (reached || !agentId) return
      reached = true
      react(agentId, 'varre-sala', { prioridade: 'ocioso', so: inbox.current })
    },
    agentId && interactive && size >= 40 && !reached ? 900 : null,
    [agentId, interactive, size],
  )
  useRequestedReaction(
    reaction,
    (r) => {
      setReacting(Date.now())
      if (!data.current.congela) return true
      pending.current = r
      return false
    },
    (r) => ref.current?.reage?.(r),
  )
  return (
    <span
      ref={inbox}
      className={`broto ${interactive ? 'broto-interativo' : ''}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <broto-pet
        key={freeze ? 'congelado' : 'vivo'}
        ref={ref}
        frozen={freeze ? 0 : undefined}
        color={color}
        state={BROTO_STATE[state] ?? 'idle'}
        size={size}
        follow={follow || undefined}
        {...(accessory !== 'nenhum' ? { acessorio: accessory } : {})}
        interactive={interactive || undefined}
        {...(finalExpression ? { expression: finalExpression } : {})}
        {...(look ? { look } : {})}
        {...(agentId ? { semente: agentId } : {})}
      />
    </span>
  )
}
