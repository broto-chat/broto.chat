import { useState } from 'react'
import { useEvent } from '../hooks/event'
import { useWhenChange } from '../hooks/whenChange'

export type Backdrop = 'nenhum' | 'pontos' | 'brotos' | 'ceu' | 'cor'
export const BACKGROUNDS: { id: Backdrop }[] = [
  { id: 'nenhum' },
  { id: 'pontos' },
  { id: 'brotos' },
  { id: 'ceu' },
  { id: 'cor' },
]
const VALID = new Set<string>(BACKGROUNDS.map((f) => f.id))

export interface BackgroundPreferences {
  todas: Backdrop
  conversas: Record<string, Backdrop>
}
export const WITHOUT_BACKGROUND: BackgroundPreferences = { todas: 'nenhum', conversas: {} }

export function readPreferences(raw: string | null): BackgroundPreferences {
  try {
    const p = JSON.parse(raw ?? 'null') as Partial<BackgroundPreferences> | null
    if (!p || typeof p !== 'object') return WITHOUT_BACKGROUND
    const conversations: Record<string, Backdrop> = {}
    for (const [k, v] of Object.entries(p.conversas ?? {})) if (VALID.has(v)) conversations[k] = v as Backdrop
    return {
      todas: VALID.has(p.todas as string) ? (p.todas as Backdrop) : 'nenhum',
      conversas: conversations,
    }
  } catch {
    return WITHOUT_BACKGROUND
  }
}

export const backgroundOf = (p: BackgroundPreferences, conversationId: string): Backdrop =>
  p.conversas[conversationId] ?? p.todas

export const backgroundShown = (
  p: BackgroundPreferences,
  conversationId: string,
  fresh: boolean,
): Backdrop =>
  fresh && !hasOwn(p, conversationId) && p.todas === 'nenhum' ? 'brotos' : backgroundOf(p, conversationId)

export function changeBackground(
  p: BackgroundPreferences,
  scope: 'todas' | 'esta',
  conversationId: string,
  f: Backdrop,
): BackgroundPreferences {
  if (scope === 'esta') return { ...p, conversas: { ...p.conversas, [conversationId]: f } }
  const { [conversationId]: _, ...resto } = p.conversas
  return { todas: f, conversas: resto }
}

export const hasOwn = (p: BackgroundPreferences, conversationId: string) => conversationId in p.conversas

const key = (ws: string) => `broto:fundo:${ws}`
const EVENT = 'broto-fundo'

function read(ws: string): BackgroundPreferences {
  try {
    return readPreferences(localStorage.getItem(key(ws)))
  } catch {
    return readPreferences(null)
  }
}

export function useBackgrounds(ws: string): [BackgroundPreferences, (p: BackgroundPreferences) => void] {
  const [p, setP] = useState(() => read(ws))
  useWhenChange([ws], () => setP(read(ws)))
  useEvent('janela', 'storage', () => setP(read(ws)))
  useEvent('janela', EVENT, () => setP(read(ws)))
  const save = (fresh: BackgroundPreferences) => {
    setP(fresh)
    try {
      localStorage.setItem(key(ws), JSON.stringify(fresh))
    } catch {}
    window.dispatchEvent(new Event(EVENT))
  }
  return [p, save]
}
