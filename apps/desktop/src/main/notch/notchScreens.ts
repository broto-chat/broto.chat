import type { NotchInput, NotchSize, WorkspaceLanguage } from '@broto/types'
import { screen } from 'electron'

export function validScreens(v: unknown): number[] | null {
  if (!Array.isArray(v)) return null
  const ids = [...new Set(v.filter((x): x is number => Number.isInteger(x) && x >= 0 && x <= 0xffffffff))]
  return ids.length ? ids.slice(0, 16) : null
}

export const screenIds = () => screen.getAllDisplays().map((d) => d.id)

export const NOTCH_SCALE: Record<NotchSize, number> = { menor: 0.9, padrao: 1, maior: 1.15 }

export function screenMessages(
  c: { notchTelas: number[] | null; notchTamanho?: NotchSize | null | undefined },
  enabled: number[],
  language: WorkspaceLanguage = 'en',
): NotchInput[] {
  const present = new Set(enabled)
  const ids = c.notchTelas?.some((id) => present.has(id)) ? c.notchTelas : null
  return [
    { v: 1, tipo: 'telas', ids },
    {
      v: 1,
      tipo: 'prefs',
      olhosSeguem: true,
      reacoes: 'todas',
      escala: NOTCH_SCALE[c.notchTamanho ?? 'padrao'],
      idioma: language,
    },
  ]
}
