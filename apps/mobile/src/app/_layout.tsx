import { Stack } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { Platform } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { ouveToques } from '@/cliente/avisos'
import { useEstado } from '@/cliente/estado'
import { comeca } from '@/cliente/sessao'
import { useComecaOApp, useEscondeAAbertura, useToquesDosAvisos } from '@/ganchos/app'
import { useOpcoesDeTela } from '@/ui/cabecalho'
import { useAgrupado, useCores } from '@/ui/tema'

void SplashScreen.preventAutoHideAsync().catch(() => {})

export default function Raiz() {
  const cores = useCores()
  const agrupado = useAgrupado()
  const opcoes = useOpcoesDeTela()
  const carregando = useEstado((e) => e.carregando)
  const entrou = useEstado((e) => !!e.cliente)
  useComecaOApp(comeca)
  useEscondeAAbertura(!carregando)
  useToquesDosAvisos(entrou, ouveToques)
  if (carregando) return null
  const ios = Platform.OS === 'ios'
  const folha = {
    presentation: 'formSheet' as const,
    sheetAllowedDetents: [0.85],
    sheetGrabberVisible: true,
    sheetExpandsWhenScrolledToEdge: false,
    sheetCornerRadius: ios ? undefined : 28,
    contentStyle: { backgroundColor: agrupado.pagina },
    headerStyle: { backgroundColor: ios ? 'transparent' : agrupado.pagina },
    headerTransparent: ios,
    headerShown: true,
  }
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: cores.fundo }}>
      <SafeAreaProvider>
        <StatusBar style="auto" />
        <Stack screenOptions={opcoes}>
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
          <Stack.Screen name="ajustes" options={{ ...folha, title: 'Ajustes' }} />
          <Stack.Screen name="agente/[id]" options={{ ...folha, title: '' }} />
          <Stack.Screen name="tarefa/[id]" options={{ ...folha, title: '' }} />
          <Stack.Screen name="tela/[agente]" options={{ title: '' }} />
        </Stack>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  )
}
