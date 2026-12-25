import { dark, lightMode, radii } from '@broto/tokens'
import { useColorScheme } from 'react-native'

export type Cores = { [K in keyof typeof dark]: string }

export function useCores(): Cores {
  return useColorScheme() === 'light' ? lightMode : dark
}

const px = (v: string) => Number.parseInt(v, 10)
export const raio = {
  chip: px(radii.chip),
  controle: px(radii.controle),
  cartao: px(radii.cartao),
  painel: px(radii.painel),
  pilula: 999,
}

export function useAgrupado() {
  const claroAgora = useColorScheme() === 'light'
  const c = claroAgora ? lightMode : dark
  return { pagina: c.moldura, cartao: claroAgora ? c.fundo : c.superficie }
}
