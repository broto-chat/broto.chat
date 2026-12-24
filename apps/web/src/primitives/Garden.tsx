import type { CSSProperties } from 'react'

export const GARDEN_COLORS = ['ouro', 'bleu', 'vert', 'violet', 'orange', 'rose', 'turquoise', 'ambre']
export const GARDEN_EXPRESSIONS = ['heureux', 'curieux', 'neutre', 'attentif', 'timide', 'fier', 'somnolent']
export const TOTAL_GARDEN = 22

export interface GardenPlant {
  cor: string
  expressao: string
  tamanho: number
  congelado: number
  esquerda: number
  topo: number
  opacidade: number
  desfoque: number
  duracao: number
  atraso: number
  dx: number
  dy: number
}

export function drawGarden(total = TOTAL_GARDEN): GardenPlant[] {
  let s = 7
  const r = () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
  const plants: GardenPlant[] = []
  for (let i = 0; i < total; i++) {
    const longe = r()
    const size = Math.round(18 + (1 - longe) * 30)
    let x = r() * 100
    if (x > 32 && x < 68) x = x < 50 ? x - 30 : x + 30
    const topo = 4 + r() * 88
    const opacity = 0.25 + (1 - longe) * 0.5
    const blur = Number((longe * 1.6).toFixed(1))
    const duration = 10 + r() * 10
    const delay = -r() * 10
    const dx = Math.round((r() - 0.5) * 40)
    const dy = Math.round(-12 - r() * 30)
    plants.push({
      cor: GARDEN_COLORS[i % GARDEN_COLORS.length] as string,
      expressao: GARDEN_EXPRESSIONS[i % GARDEN_EXPRESSIONS.length] as string,
      tamanho: size,
      congelado: (i * 0.37) % 3,
      esquerda: x,
      topo,
      opacidade: opacity,
      desfoque: blur,
      duracao: duration,
      atraso: delay,
      dx,
      dy,
    })
  }
  return plants
}

const GARDEN = drawGarden()

export function Garden() {
  return (
    <div className="jardim" aria-hidden="true">
      {GARDEN.map((p, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: the list is fixed and the order is the draw
          key={i}
          className="jardim-broto"
          style={
            {
              left: `${p.esquerda}%`,
              top: `${p.topo}%`,
              '--o': p.opacidade,
              '--b': `${p.desfoque}px`,
              '--t': `${p.duracao}s`,
              '--d': `${p.atraso}s`,
              '--x': `${p.dx}px`,
              '--y': `${p.dy}px`,
            } as CSSProperties
          }
        >
          <broto-pet size={p.tamanho} color={p.cor} expression={p.expressao} frozen={p.congelado} />
        </span>
      ))}
    </div>
  )
}
