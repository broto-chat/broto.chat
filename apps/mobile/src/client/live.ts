import type { Notice } from '@broto/types'
import EventSource from 'react-native-sse'

type Events = 'aviso' | 'recarregue' | 'pronto' | 'ping'

export function listenNotices(
  url: string,
  session: string,
  o: { aoAviso: (a: Notice) => void; aoVoltar: () => void; aoMudar: (enabled: boolean) => void },
) {
  let source: EventSource<Events> | null = null
  let wait = 1000
  let closed = false
  let rollback: ReturnType<typeof setTimeout> | null = null

  const doOpen = () => {
    if (closed) return
    source = new EventSource<Events>(url, {
      headers: { authorization: `Bearer ${session}` },
      pollingInterval: 0,
    })
    source.addEventListener('pronto', () => {
      wait = 1000
      o.aoMudar(true)
      o.aoVoltar()
    })
    source.addEventListener('aviso', (ev) => {
      if (!ev.data) return
      try {
        o.aoAviso(JSON.parse(ev.data) as Notice)
      } catch {}
    })
    source.addEventListener('recarregue', () => o.aoVoltar())
    source.addEventListener('error', () => {
      o.aoMudar(false)
      source?.removeAllEventListeners()
      source?.close()
      source = null
      rollback = setTimeout(doOpen, wait)
      wait = Math.min(wait * 2, 30_000)
    })
  }
  doOpen()
  return () => {
    closed = true
    if (rollback) clearTimeout(rollback)
    source?.removeAllEventListeners()
    source?.close()
  }
}
