import type { Notice } from '@broto/tipos'
import EventSource from 'react-native-sse'

type Eventos = 'aviso' | 'recarregue' | 'pronto' | 'ping'

export function ouveAvisos(
  url: string,
  sessao: string,
  o: { aoAviso: (a: Notice) => void; aoVoltar: () => void; aoMudar: (ligado: boolean) => void },
) {
  let fonte: EventSource<Eventos> | null = null
  let espera = 1000
  let fechado = false
  let volta: ReturnType<typeof setTimeout> | null = null

  const abre = () => {
    if (fechado) return
    fonte = new EventSource<Eventos>(url, {
      headers: { authorization: `Bearer ${sessao}` },
      pollingInterval: 0,
    })
    fonte.addEventListener('pronto', () => {
      espera = 1000
      o.aoMudar(true)
      o.aoVoltar()
    })
    fonte.addEventListener('aviso', (ev) => {
      if (!ev.data) return
      try {
        o.aoAviso(JSON.parse(ev.data) as Notice)
      } catch {}
    })
    fonte.addEventListener('recarregue', () => o.aoVoltar())
    fonte.addEventListener('error', () => {
      o.aoMudar(false)
      fonte?.removeAllEventListeners()
      fonte?.close()
      fonte = null
      volta = setTimeout(abre, espera)
      espera = Math.min(espera * 2, 30_000)
    })
  }
  abre()
  return () => {
    fechado = true
    if (volta) clearTimeout(volta)
    fonte?.removeAllEventListeners()
    fonte?.close()
  }
}
