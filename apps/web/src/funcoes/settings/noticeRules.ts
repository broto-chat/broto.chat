export type CardState = 'carregando' | 'sem-suporte' | 'bloqueado' | 'desligado' | 'ligado'

export interface Environment {
  temNotification: boolean
  temServiceWorker: boolean
  temPushManager: boolean
  seguro: boolean
  host: string
}

export function hasSupport(a: Environment): boolean {
  const local = a.host === 'localhost' || a.host === '127.0.0.1' || a.host.endsWith('.localhost')
  return a.temNotification && a.temServiceWorker && a.temPushManager && (a.seguro || local)
}

export function cardState(i: {
  suporte: boolean
  permissao: NotificationPermission | 'indisponivel'
  inscrito: boolean
}): Exclude<CardState, 'carregando'> {
  if (!i.suporte) return 'sem-suporte'
  if (i.permissao === 'denied') return 'bloqueado'
  return i.inscrito && i.permissao === 'granted' ? 'ligado' : 'desligado'
}

export async function deviceId(endpoint: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint))
  return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 16)
}

export function deviceName(ua: string): string {
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /OPR\/|Opera/.test(ua)
      ? 'Opera'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Chrome\/|CriOS\//.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua)
            ? 'Safari'
            : 'Browser'
  const system = /Android/.test(ua)
    ? 'Android'
    : /iPhone|iPad/.test(ua)
      ? 'iPhone'
      : /Mac OS X|Macintosh/.test(ua)
        ? 'Mac'
        : /Windows/.test(ua)
          ? 'Windows'
          : /Linux|X11/.test(ua)
            ? 'Linux'
            : ''
  return system ? `${browser}, ${system}` : browser
}

export function enabledIn(ms: number, language: string): string {
  const d = new Date(ms)
  const day = d.toLocaleDateString(language, { day: 'numeric', month: 'short' })
  const hour = d.toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit', hour12: false })
  return `${day}, ${hour}`
}

export function keyForUint8(base64url: string): Uint8Array<ArrayBuffer> {
  const b = (base64url + '='.repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(b)
  const output = new Uint8Array(new ArrayBuffer(bin.length))
  for (let i = 0; i < bin.length; i++) output[i] = bin.charCodeAt(i)
  return output
}

export interface Device {
  id: string
  nome: string
  app: boolean
  criadoEm: number
}

export function sortDevices(list: Device[], current: string | null): Device[] {
  return list
    .filter((a) => !a.app)
    .sort((x, y) => Number(y.id === current) - Number(x.id === current) || y.criadoEm - x.criadoEm)
}
