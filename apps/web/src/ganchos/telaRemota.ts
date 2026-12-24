import { translate } from '@broto/types'
import { type RefObject, useRef, useState } from 'react'
import { useSincroniza } from './interno'

export type EstadoDaTela = 'ligando' | 'ao-vivo' | 'caiu'

const DEMO = import.meta.env.VITE_ROTA === 'memoria'

export function useTelaVnc(
  caixa: RefObject<HTMLElement | null>,
  { url, assumir, aoCair }: { url: string; assumir: boolean; aoCair?: (motivo: string) => void },
) {
  const [estado, setEstado] = useState<EstadoDaTela>('ligando')
  const cair = useRef(aoCair)
  cair.current = aoCair
  useSincroniza(() => {
    if (DEMO) {
      setEstado('ao-vivo')
      return
    }
    const alvo = caixa.current
    if (!alvo) return
    let rfb: import('@novnc/novnc').default | null = null
    let vivo = true
    setEstado('ligando')
    import('@novnc/novnc')
      .then(({ default: RFB }) => {
        if (!vivo) return
        rfb = new RFB(alvo, url, { shared: true })
        rfb.viewOnly = !assumir
        rfb.scaleViewport = true
        rfb.resizeSession = false
        rfb.focusOnClick = assumir
        rfb.background = 'transparent'
        rfb.addEventListener('connect', () => {
          setEstado('ao-vivo')
          if (assumir) rfb?.focus()
        })
        rfb.addEventListener('disconnect', () => {
          if (!vivo) return
          setEstado('caiu')
          cair.current?.(translate('client.screen.dropped'))
        })
      })
      .catch(() => setEstado('caiu'))
    return () => {
      vivo = false
      rfb?.disconnect()
    }
  }, [url, assumir])
  return estado
}

export interface PedidoDeMiniatura {
  url: string | null
  aCada: number
  temConteudo: (img: HTMLImageElement) => Promise<boolean>
}

export function useMiniaturaDaTela({ url, aCada, temConteudo }: PedidoDeMiniatura) {
  const [foto, setFoto] = useState<string | null>(null)
  useSincroniza(() => {
    if (!url) return
    let vivo = true
    let ocupado = false
    let atual: string | null = null
    let anterior: string | null = null
    const pega = async () => {
      if (ocupado || document.visibilityState !== 'visible') return
      ocupado = true
      try {
        const r = await fetch(url, { credentials: 'same-origin' })
        if (!vivo || r.status !== 200) return
        const novo = URL.createObjectURL(await r.blob())
        const img = new Image()
        img.src = novo
        await img.decode()
        if (!vivo || !(await temConteudo(img))) {
          URL.revokeObjectURL(novo)
          return
        }
        if (anterior) URL.revokeObjectURL(anterior)
        anterior = atual
        atual = novo
        setFoto(novo)
      } catch {
      } finally {
        ocupado = false
      }
    }
    pega()
    const t = setInterval(pega, aCada)
    const volta = () => document.visibilityState === 'visible' && pega()
    document.addEventListener('visibilitychange', volta)
    return () => {
      vivo = false
      clearInterval(t)
      document.removeEventListener('visibilitychange', volta)
      if (atual) URL.revokeObjectURL(atual)
      if (anterior) URL.revokeObjectURL(anterior)
    }
  }, [url, aCada])
  return foto
}
