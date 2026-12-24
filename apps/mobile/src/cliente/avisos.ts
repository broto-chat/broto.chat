import { translate } from '@broto/tipos'
import Constants from 'expo-constants'
import * as Device from 'expo-device'
import * as Notifications from 'expo-notifications'
import { router } from 'expo-router'
import { Platform } from 'react-native'
import type { Cliente } from './api'
import { rotaDoAviso } from './rotaDoAviso'

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
})

let tokenAtual: string | null = null

export async function ligaAvisos(cliente: Cliente) {
  if (Platform.OS === 'web' || !Device.isDevice) return
  if (Platform.OS === 'android')
    await Notifications.setNotificationChannelAsync('avisos', {
      name: translate('push.channel'),
      importance: Notifications.AndroidImportance.HIGH,
    })
  const atual = await Notifications.getPermissionsAsync()
  const licenca = atual.granted ? atual : await Notifications.requestPermissionsAsync()
  if (!licenca.granted) return
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined
  const projectId = extra?.eas?.projectId ?? Constants.easConfig?.projectId
  if (!projectId) return
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId })
  tokenAtual = data
  await cliente.registraAparelho(data)
}

export async function desligaAvisos(cliente: Cliente | null) {
  if (cliente && tokenAtual) await cliente.esqueceAparelho(tokenAtual).catch(() => {})
  tokenAtual = null
}

export function ouveToques() {
  if (Platform.OS === 'web') return () => {}
  const abre = (r: Notifications.NotificationResponse | null) => {
    if (r) router.push(rotaDoAviso(r.notification.request.content.data?.url) as never)
  }
  void Notifications.getLastNotificationResponseAsync().then(abre)
  const s = Notifications.addNotificationResponseReceivedListener(abre)
  return () => s.remove()
}
