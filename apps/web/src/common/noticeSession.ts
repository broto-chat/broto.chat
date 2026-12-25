import { api } from '../client/api'

let inFlight: Promise<void> = Promise.resolve()

async function renew() {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
  if (!('serviceWorker' in navigator)) return
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager?.getSubscription()
  if (sub) await api.renovaPush(sub.endpoint)
}

export function renewNotices() {
  inFlight = renew().catch(() => {})
  return inFlight
}

export const noticesRenewed = () => inFlight
