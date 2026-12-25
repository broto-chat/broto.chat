import { dark, lightMode, radii } from '@broto/tokens'
import { useColorScheme } from 'react-native'

export type Colors = { [K in keyof typeof dark]: string }

export function useColors(): Colors {
  return useColorScheme() === 'light' ? lightMode : dark
}

const px = (v: string) => Number.parseInt(v, 10)
export const radius = {
  chip: px(radii.chip),
  controle: px(radii.controle),
  cartao: px(radii.cartao),
  painel: px(radii.painel),
  pilula: 999,
}

export function useGrouped() {
  const lightNow = useColorScheme() === 'light'
  const c = lightNow ? lightMode : dark
  return { pagina: c.moldura, cartao: lightNow ? c.fundo : c.superficie }
}
