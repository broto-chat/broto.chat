export type EstadoDoCartao = 'carregando' | 'sem-suporte' | 'bloqueado' | 'desligado' | 'ligado'

export interface Ambiente {
  temNotification: boolean
  temServiceWorker: boolean
  temPushManager: boolean
  seguro: boolean
  host: string
}

export function temSuporte(a: Ambiente): boolean {
  const local = a.host === 'localhost' || a.host === '127.0.0.1' || a.host.endsWith('.localhost')
  return a.temNotification && a.temServiceWorker && a.temPushManager && (a.seguro || local)
}

export function estadoDoCartao(i: {
  suporte: boolean
  permissao: NotificationPermission | 'indisponivel'
  inscrito: boolean
}): Exclude<EstadoDoCartao, 'carregando'> {
  if (!i.suporte) return 'sem-suporte'
  if (i.permissao === 'denied') return 'bloqueado'
  return i.inscrito && i.permissao === 'granted' ? 'ligado' : 'desligado'
}

export async function idDoAparelho(endpoint: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint))
  return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 16)
}

export function nomeDoAparelho(ua: string): string {
  const navegador = /Edg\//.test(ua)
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
  const sistema = /Android/.test(ua)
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
  return sistema ? `${navegador}, ${sistema}` : navegador
}

export function ligadoEm(ms: number, idioma: string): string {
  const d = new Date(ms)
  const dia = d.toLocaleDateString(idioma, { day: 'numeric', month: 'short' })
  const hora = d.toLocaleTimeString(idioma, { hour: '2-digit', minute: '2-digit', hour12: false })
  return `${dia}, ${hora}`
}

export function chaveParaUint8(base64url: string): Uint8Array<ArrayBuffer> {
  const b = (base64url + '='.repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(b)
  const saida = new Uint8Array(new ArrayBuffer(bin.length))
  for (let i = 0; i < bin.length; i++) saida[i] = bin.charCodeAt(i)
  return saida
}

export interface Aparelho {
  id: string
  nome: string
  app: boolean
  criadoEm: number
}

export function ordenaAparelhos(lista: Aparelho[], atual: string | null): Aparelho[] {
  return lista
    .filter((a) => !a.app)
    .sort((x, y) => Number(y.id === atual) - Number(x.id === atual) || y.criadoEm - x.criadoEm)
}
