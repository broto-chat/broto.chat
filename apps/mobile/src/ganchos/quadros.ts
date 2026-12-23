import { useEffectEvent } from 'react'
import { useSincroniza } from './interno'
import { entraNosQuadros, type Ouvinte } from './quadros.quente'

export { agoraEmSegundos } from './quadros.quente'

export function useQuadrosDoMascote(f: (t: number) => void, fps: number, ligado: boolean) {
  const tique = useEffectEvent(f)
  useSincroniza(() => {
    if (!ligado) return
    const o: Ouvinte = { f: (t) => tique(t), passo: 1000 / fps - 2, ultimo: 0 }
    return entraNosQuadros(o)
  }, [fps, ligado])
}
