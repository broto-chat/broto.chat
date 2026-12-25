import type { NativeStackNavigationOptions } from 'expo-router/native-stack'
import { useColors } from './theme'

export function useScreenOptions(): NativeStackNavigationOptions {
  const colors = useColors()
  return {
    headerStyle: { backgroundColor: colors.fundo },
    headerTintColor: colors.texto,
    headerTitleStyle: { color: colors.texto },
    headerShadowVisible: false,
    headerBackButtonDisplayMode: 'minimal',
    contentStyle: { backgroundColor: colors.fundo },
  }
}
