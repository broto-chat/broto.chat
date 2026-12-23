import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'

export interface Guardado {
  base: string
  sessao: string
  workspaceId: string
}

const CHAVE = 'broto.sessao'

export async function leGuardado(): Promise<Guardado | null> {
  const bruto =
    Platform.OS === 'web' ? globalThis.localStorage?.getItem(CHAVE) : await SecureStore.getItemAsync(CHAVE)
  if (!bruto) return null
  try {
    const g = JSON.parse(bruto) as Partial<Guardado>
    return g.base && g.sessao && g.workspaceId ? (g as Guardado) : null
  } catch {
    return null
  }
}

export async function guarda(g: Guardado | null) {
  if (Platform.OS === 'web') {
    if (g) globalThis.localStorage?.setItem(CHAVE, JSON.stringify(g))
    else globalThis.localStorage?.removeItem(CHAVE)
    return
  }
  if (g) await SecureStore.setItemAsync(CHAVE, JSON.stringify(g))
  else await SecureStore.deleteItemAsync(CHAVE)
}
