export type Fundo = 'nenhum' | 'pontos' | 'brotos' | 'ceu' | 'cor'
export const FUNDOS: { id: Fundo }[] = [
  { id: 'nenhum' },
  { id: 'pontos' },
  { id: 'brotos' },
  { id: 'ceu' },
  { id: 'cor' },
]
const VALIDOS = new Set<string>(FUNDOS.map((f) => f.id))

export interface PrefsFundo {
  todas: Fundo
  conversas: Record<string, Fundo>
}
export const SEM_FUNDO: PrefsFundo = { todas: 'nenhum', conversas: {} }

export function lePrefs(bruto: string | null): PrefsFundo {
  try {
    const p = JSON.parse(bruto ?? 'null') as Partial<PrefsFundo> | null
    if (!p || typeof p !== 'object') return SEM_FUNDO
    const conversas: Record<string, Fundo> = {}
    for (const [k, v] of Object.entries(p.conversas ?? {})) if (VALIDOS.has(v)) conversas[k] = v as Fundo
    return { todas: VALIDOS.has(p.todas as string) ? (p.todas as Fundo) : 'nenhum', conversas }
  } catch {
    return SEM_FUNDO
  }
}

export const fundoDe = (p: PrefsFundo, conversaId: string): Fundo => p.conversas[conversaId] ?? p.todas

export function mudaFundo(p: PrefsFundo, escopo: 'todas' | 'esta', conversaId: string, f: Fundo): PrefsFundo {
  if (escopo === 'esta') return { ...p, conversas: { ...p.conversas, [conversaId]: f } }
  const { [conversaId]: _, ...resto } = p.conversas
  return { todas: f, conversas: resto }
}

export const temProprio = (p: PrefsFundo, conversaId: string) => conversaId in p.conversas
