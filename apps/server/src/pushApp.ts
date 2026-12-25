import type { WorkspaceLanguage } from '@broto/types'
import { translateInLanguage } from './http/language'
import type { PushNotice } from './webpush'

export const APP_PREFIX = 'expo:'
const SERVICE = 'https://exp.host/--/api/v2/push/send'

export const validAppToken = (t: string) => /^Expo(nent)?PushToken\[[\w-]{10,200}\]$/.test(t)
export const isFromApp = (endpoint: string) => endpoint.startsWith(APP_PREFIX)

type Search = (url: string, init: RequestInit) => Promise<Response>

const GENERIC: Record<string, string> = {
  aprovacoes: 'Something is waiting for your ok.',
  falhas: 'A task could not finish.',
  entregas: 'Something is ready in the Library.',
  mencoes: 'You were mentioned in a conversation.',
  teste: 'If you read this, notifications on this device work.',
}

export async function sendPushApp(
  endpoints: string[],
  notice: Pick<PushNotice, 'url' | 'etiqueta'>,
  language: WorkspaceLanguage,
  search: Search = fetch,
): Promise<string[]> {
  const valid = endpoints.filter((e) => validAppToken(e.slice(APP_PREFIX.length)))
  const deadSubscriptions = endpoints.filter((e) => !valid.includes(e))
  if (!valid.length) return deadSubscriptions
  const text = translateInLanguage(language, GENERIC[notice.etiqueta ?? ''] ?? 'There is news for you.')
  try {
    const r = await search(SERVICE, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(
        valid.map((e) => ({
          to: e.slice(APP_PREFIX.length),
          title: 'broto.chat',
          body: text,
          sound: 'default',
          priority: 'high',
          ttl: 3600,
          data: { url: notice.url },
          ...(notice.etiqueta ? { collapseId: notice.etiqueta, threadId: notice.etiqueta } : {}),
        })),
      ),
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    })
    if (!r.ok) return deadSubscriptions
    const { data } = (await r.json()) as { data?: { status?: string; details?: { error?: string } }[] }
    data?.forEach((t, i) => {
      const e = valid[i]
      if (e && t.status === 'error' && t.details?.error === 'DeviceNotRegistered') deadSubscriptions.push(e)
    })
  } catch {}
  return deadSubscriptions
}
