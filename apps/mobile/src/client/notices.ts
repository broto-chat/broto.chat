import { translate } from '@broto/types'
import Constants from 'expo-constants'
import * as Device from 'expo-device'
import * as Notifications from 'expo-notifications'
import { router } from 'expo-router'
import { Platform } from 'react-native'
import type { Client } from './api'
import { noticeRoute } from './noticeRoute'

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
})

let currentToken: string | null = null

export async function enableNotices(client: Client) {
  if (Platform.OS === 'web' || !Device.isDevice) return
  if (Platform.OS === 'android')
    await Notifications.setNotificationChannelAsync('avisos', {
      name: translate('push.channel'),
      importance: Notifications.AndroidImportance.HIGH,
    })
  const current = await Notifications.getPermissionsAsync()
  const licenca = current.granted ? current : await Notifications.requestPermissionsAsync()
  if (!licenca.granted) return
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined
  const projectId = extra?.eas?.projectId ?? Constants.easConfig?.projectId
  if (!projectId) return
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId })
  currentToken = data
  await client.registraAparelho(data)
}

export async function disableNotices(client: Client | null) {
  if (client && currentToken) await client.esqueceAparelho(currentToken).catch(() => {})
  currentToken = null
}

export function listenTouches() {
  if (Platform.OS === 'web') return () => {}
  const doOpen = (r: Notifications.NotificationResponse | null) => {
    if (r) router.push(noticeRoute(r.notification.request.content.data?.url) as never)
  }
  void Notifications.getLastNotificationResponseAsync().then(doOpen)
  const s = Notifications.addNotificationResponseReceivedListener(doOpen)
  return () => s.remove()
}
