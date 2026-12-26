import { AppState } from 'react-native'

export type Ouvinte = { f: (t: number) => void; passo: number; ultimo: number }

const listeners = new Set<Ouvinte>()
const START = Date.now()
let loop: number | null = null
let active = AppState.currentState !== 'background'

function frame() {
  loop = null
  if (!active || listeners.size === 0) return
  const now = Date.now() - START
  for (const o of listeners)
    if (now - o.ultimo >= o.passo) {
      o.ultimo = now
      o.f(now / 1000)
    }
  loop = requestAnimationFrame(frame)
}

const enable = () => {
  if (loop === null && active && listeners.size) loop = requestAnimationFrame(frame)
}

AppState.addEventListener('change', (s) => {
  active = s !== 'background'
  enable()
})

export const secondNow = () => (Date.now() - START) / 1000

export function enterInFrames(o: Ouvinte) {
  listeners.add(o)
  enable()
  return () => {
    listeners.delete(o)
  }
}
