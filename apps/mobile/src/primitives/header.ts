import type { NativeStackNavigationOptions } from 'expo-router/native-stack'
import { useCores } from './theme'

export function useOpcoesDeTela(): NativeStackNavigationOptions {
  const cores = useCores()
  return {
    headerStyle: { backgroundColor: cores.fundo },
    headerTintColor: cores.texto,
    headerTitleStyle: { color: cores.texto },
    headerShadowVisible: false,
    headerBackButtonDisplayMode: 'minimal',
    contentStyle: { backgroundColor: cores.fundo },
  }
}
