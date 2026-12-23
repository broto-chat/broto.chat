import type { AvisoPush } from './webpush'

export const PREFIXO_APP = 'expo:'
const SERVICO = 'https://exp.host/--/api/v2/push/send'

export const tokenDoAppValido = (t: string) => /^Expo(nent)?PushToken\[[\w-]{10,200}\]$/.test(t)
export const ehDoApp = (endpoint: string) => endpoint.startsWith(PREFIXO_APP)

type Busca = (url: string, init: RequestInit) => Promise<Response>

export async function enviaPushApp(
  endpoints: string[],
  aviso: AvisoPush,
  busca: Busca = fetch,
): Promise<string[]> {
  const validos = endpoints.filter((e) => tokenDoAppValido(e.slice(PREFIXO_APP.length)))
  const mortos = endpoints.filter((e) => !validos.includes(e))
  if (!validos.length) return mortos
  try {
    const r = await busca(SERVICO, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(
        validos.map((e) => ({
          to: e.slice(PREFIXO_APP.length),
          title: aviso.titulo,
          body: aviso.texto,
          sound: 'default',
          priority: 'high',
          ttl: 3600,
          data: { url: aviso.url },
          ...(aviso.etiqueta ? { collapseId: aviso.etiqueta, threadId: aviso.etiqueta } : {}),
        })),
      ),
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    })
    if (!r.ok) return mortos
    const { data } = (await r.json()) as { data?: { status?: string; details?: { error?: string } }[] }
    data?.forEach((t, i) => {
      const e = validos[i]
      if (e && t.status === 'error' && t.details?.error === 'DeviceNotRegistered') mortos.push(e)
    })
  } catch {}
  return mortos
}
