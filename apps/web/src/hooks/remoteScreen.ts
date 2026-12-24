import { translate } from '@broto/types'
import { type RefObject, useRef, useState } from 'react'
import { useSync } from './internal'

export type ScreenState = 'ligando' | 'ao-vivo' | 'caiu'

const DEMO = import.meta.env.VITE_ROTA === 'memoria'

export function useVncScreen(
  inbox: RefObject<HTMLElement | null>,
  { url, assumir, aoCair }: { url: string; assumir: boolean; aoCair?: (reason: string) => void },
) {
  const [state, setState] = useState<ScreenState>('ligando')
  const fall = useRef(aoCair)
  fall.current = aoCair
  useSync(() => {
    if (DEMO) {
      setState('ao-vivo')
      return
    }
    const target = inbox.current
    if (!target) return
    let rfb: import('@novnc/novnc').default | null = null
    let alive = true
    setState('ligando')
    import('@novnc/novnc')
      .then(({ default: RFB }) => {
        if (!alive) return
        rfb = new RFB(target, url, { shared: true })
        rfb.viewOnly = !assumir
        rfb.scaleViewport = true
        rfb.resizeSession = false
        rfb.focusOnClick = assumir
        rfb.background = 'transparent'
        rfb.addEventListener('connect', () => {
          setState('ao-vivo')
          if (assumir) rfb?.focus()
        })
        rfb.addEventListener('disconnect', () => {
          if (!alive) return
          setState('caiu')
          fall.current?.(translate('client.screen.dropped'))
        })
      })
      .catch(() => setState('caiu'))
    return () => {
      alive = false
      rfb?.disconnect()
    }
  }, [url, assumir])
  return state
}

export interface ThumbnailRequest {
  url: string | null
  aCada: number
  temConteudo: (image: HTMLImageElement) => Promise<boolean>
}

export function useScreenThumbnail({ url, aCada, temConteudo }: ThumbnailRequest) {
  const [photo, setPhoto] = useState<string | null>(null)
  useSync(() => {
    if (!url) return
    let alive = true
    let busy = false
    let current: string | null = null
    let previous: string | null = null
    const get = async () => {
      if (busy || document.visibilityState !== 'visible') return
      busy = true
      try {
        const r = await fetch(url, { credentials: 'same-origin' })
        if (!alive || r.status !== 200) return
        const fresh = URL.createObjectURL(await r.blob())
        const image = new Image()
        image.src = fresh
        await image.decode()
        if (!alive || !(await temConteudo(image))) {
          URL.revokeObjectURL(fresh)
          return
        }
        if (previous) URL.revokeObjectURL(previous)
        previous = current
        current = fresh
        setPhoto(fresh)
      } catch {
      } finally {
        busy = false
      }
    }
    get()
    const t = setInterval(get, aCada)
    const rollback = () => document.visibilityState === 'visible' && get()
    document.addEventListener('visibilitychange', rollback)
    return () => {
      alive = false
      clearInterval(t)
      document.removeEventListener('visibilitychange', rollback)
      if (current) URL.revokeObjectURL(current)
      if (previous) URL.revokeObjectURL(previous)
    }
  }, [url, aCada])
  return photo
}
