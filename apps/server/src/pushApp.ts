import { DEFAULT_LANGUAGE, type WorkspaceLanguage } from '@broto/types'
import { translateInLanguage } from './http/language'
import type { PushNotice } from './webpush'

export const APP_PREFIX = 'expo:'
const SERVICE = 'https://exp.host/--/api/v2/push/send'

export const validAppToken = (t: string) => /^Expo(nent)?PushToken\[[\w-]{10,200}\]$/.test(t)
export const isFromApp = (endpoint: string) => endpoint.startsWith(APP_PREFIX)

type Search = (url: string, init: RequestInit) => Promise<Response>

const TEXT_BY_TAG: Record<string, string> = {
  aprovacoes: 'An agent is asking for your ok',
  falhas: 'An agent could not finish',
  mencoes: 'You were mentioned',
  entregas: 'Something is ready in the Library',
  teste: 'Notifications on this device work',
}

export function appNoticeText(tag: string | undefined, language: WorkspaceLanguage) {
  const text = (tag && TEXT_BY_TAG[tag]) || 'Something new on broto.chat'
  return { title: 'broto.chat', body: translateInLanguage(language, text) }
}

export async function sendPushApp(
  endpoints: string[],
  notice: PushNotice,
  search: Search = fetch,
  language: WorkspaceLanguage = DEFAULT_LANGUAGE,
): Promise<string[]> {
  const valid = endpoints.filter((e) => validAppToken(e.slice(APP_PREFIX.length)))
  const deadSubscriptions = endpoints.filter((e) => !valid.includes(e))
  if (!valid.length) return deadSubscriptions
  const { title, body } = appNoticeText(notice.etiqueta, language)
  try {
    const r = await search(SERVICE, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(
        valid.map((e) => ({
          to: e.slice(APP_PREFIX.length),
          title,
          body,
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
