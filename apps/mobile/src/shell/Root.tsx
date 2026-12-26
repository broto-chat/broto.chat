import { Stack } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { Platform } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { hatPhotos } from '@/client/hats'
import { listenTouches } from '@/client/notices'
import { start } from '@/client/session'
import { useAppState } from '@/client/state'
import { t } from '@/common/i18n'
import { useHideOpening, useNoticeTouches, useStartApp } from '@/hooks/app'
import { HatPhotos } from '@/primitives/Broto'
import { useScreenOptions } from '@/primitives/header'
import { useColors, useGrouped } from '@/primitives/theme'
import { enableMascotInState } from '@/shell/mascotInState'

void SplashScreen.preventAutoHideAsync().catch(() => {})
enableMascotInState()

export default function Root() {
  const colors = useColors()
  const grouped = useGrouped()
  const options = useScreenOptions()
  const loading = useAppState((e) => e.carregando)
  const entered = useAppState((e) => !!e.cliente)
  useStartApp(start)
  useHideOpening(!loading)
  useNoticeTouches(entered, listenTouches)
  if (loading) return null
  const ios = Platform.OS === 'ios'
  const folha = {
    presentation: 'formSheet' as const,
    sheetAllowedDetents: [0.85],
    sheetGrabberVisible: true,
    sheetExpandsWhenScrolledToEdge: false,
    sheetCornerRadius: ios ? undefined : 28,
    contentStyle: { backgroundColor: grouped.pagina },
    headerStyle: { backgroundColor: ios ? 'transparent' : grouped.pagina },
    headerTransparent: ios,
    headerShown: true,
  }
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.fundo }}>
      <SafeAreaProvider>
        <StatusBar style="auto" />
        <HatPhotos value={hatPhotos}>
          <Stack screenOptions={options}>
            <Stack.Screen name="index" options={{ headerShown: false }} />
            <Stack.Screen
              name="entrar"
              options={{ headerShown: false, gestureEnabled: false, animation: 'fade' }}
            />
            <Stack.Screen
              name="menu"
              options={{
                headerShown: false,
                presentation: 'transparentModal',
                animation: 'none',
                contentStyle: { backgroundColor: 'transparent' },
              }}
            />
            <Stack.Screen name="caixa" options={{ headerShown: false }} />
            <Stack.Screen name="agentes" options={{ headerShown: false }} />
            <Stack.Screen name="tarefas" options={{ headerShown: false }} />
            <Stack.Screen name="conversa/[id]" options={{ headerShown: false }} />
            <Stack.Screen name="ajustes" options={{ ...folha, title: t('settings.title') }} />
            <Stack.Screen name="agente/[id]" options={{ ...folha, title: '' }} />
            <Stack.Screen name="tarefa/[id]" options={{ ...folha, title: '' }} />
            <Stack.Screen name="tela/[agente]" options={{ title: '' }} />
          </Stack>
        </HatPhotos>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  )
}
