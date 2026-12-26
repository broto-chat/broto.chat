import { useEffectEvent } from 'react'
import { enterInFrames, type Ouvinte } from './frames.hot'
import { useSync } from './internal'

export { secondNow as agoraEmSegundos } from './frames.hot'

export function useMascotFrames(f: (t: number) => void, fps: number, enabled: boolean) {
  const tick = useEffectEvent(f)
  useSync(() => {
    if (!enabled) return
    const o: Ouvinte = { f: (t) => tick(t), passo: 1000 / fps - 2, ultimo: 0 }
    return enterInFrames(o)
  }, [fps, enabled])
}
