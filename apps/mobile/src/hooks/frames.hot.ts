import { AppState } from 'react-native'

export type Ouvinte = { f: (t: number) => void; passo: number; ultimo: number }

const ouvintes = new Set<Ouvinte>()
const INICIO = Date.now()
let laco: number | null = null
let ativo = AppState.currentState !== 'background'

function quadro() {
  laco = null
  if (!ativo || ouvintes.size === 0) return
  const agora = Date.now() - INICIO
  for (const o of ouvintes)
    if (agora - o.ultimo >= o.passo) {
      o.ultimo = agora
      o.f(agora / 1000)
    }
  laco = requestAnimationFrame(quadro)
}

const liga = () => {
  if (laco === null && ativo && ouvintes.size) laco = requestAnimationFrame(quadro)
}

AppState.addEventListener('change', (s) => {
  ativo = s !== 'background'
  liga()
})

export const agoraEmSegundos = () => (Date.now() - INICIO) / 1000

export function entraNosQuadros(o: Ouvinte) {
  ouvintes.add(o)
  liga()
  return () => {
    ouvintes.delete(o)
  }
}
