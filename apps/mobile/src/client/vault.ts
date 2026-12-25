import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'

export interface Saved {
  base: string
  sessao: string
  workspaceId: string
}

const KEY = 'broto.sessao'

export async function readSaved(): Promise<Saved | null> {
  const raw =
    Platform.OS === 'web' ? globalThis.localStorage?.getItem(KEY) : await SecureStore.getItemAsync(KEY)
  if (!raw) return null
  try {
    const g = JSON.parse(raw) as Partial<Saved>
    return g.base && g.sessao && g.workspaceId ? (g as Saved) : null
  } catch {
    return null
  }
}

export async function save(g: Saved | null) {
  if (Platform.OS === 'web') {
    if (g) globalThis.localStorage?.setItem(KEY, JSON.stringify(g))
    else globalThis.localStorage?.removeItem(KEY)
    return
  }
  if (g) await SecureStore.setItemAsync(KEY, JSON.stringify(g))
  else await SecureStore.deleteItemAsync(KEY)
}
