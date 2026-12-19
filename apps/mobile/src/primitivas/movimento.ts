import { Easing } from 'react-native-reanimated'

export const SAIDA = Easing.bezier(0.23, 1, 0.32, 1)
export const VAI_E_VOLTA = Easing.bezier(0.77, 0, 0.175, 1)
export const TEMPO = { toque: 120, rapido: 160, entrada: 220, folha: 280 } as const
export const MOLA_TOQUE = { damping: 20, stiffness: 400, mass: 0.6 } as const
