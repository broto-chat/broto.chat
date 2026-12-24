import type { NotchInput, NotchSize, WorkspaceLanguage } from '@broto/types'
import { screen } from 'electron'

export const idsDasTelas = () => screen.getAllDisplays().map((d) => d.id)

export const ESCALA_DO_NOTCH: Record<NotchSize, number> = { menor: 0.9, padrao: 1, maior: 1.15 }

export function mensagensDasTelas(
  c: { notchTelas: number[] | null; notchTamanho?: NotchSize | null | undefined },
  ligadas: number[],
  idioma: WorkspaceLanguage = 'en',
): NotchInput[] {
  const presentes = new Set(ligadas)
  const ids = c.notchTelas?.some((id) => presentes.has(id)) ? c.notchTelas : null
  return [
    { v: 1, tipo: 'telas', ids },
    {
      v: 1,
      tipo: 'prefs',
      olhosSeguem: true,
      reacoes: 'todas',
      escala: ESCALA_DO_NOTCH[c.notchTamanho ?? 'padrao'],
      idioma,
    },
  ]
}
