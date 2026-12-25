import { Easing } from 'react-native-reanimated'

export const OUTPUT = Easing.bezier(0.23, 1, 0.32, 1)
export const BACK_AND_FORTH = Easing.bezier(0.77, 0, 0.175, 1)
export const TIME = { toque: 120, rapido: 160, entrada: 220, folha: 280 } as const
export const TOUCH_SPRING = { damping: 20, stiffness: 400, mass: 0.6 } as const
