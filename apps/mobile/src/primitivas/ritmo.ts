import { Platform } from 'react-native'

export const LADO = 16
export const ESPACO = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32 } as const
const android = Platform.OS === 'android'
export const TOQUE = android ? 48 : 44
export const LINHA_AGRUPADA = android ? 56 : 52
export const AVATAR_LISTA = 40
export const LINHA_LISTA = 72
export const INICIO_DIVISORIA = LADO + AVATAR_LISTA + ESPACO.m
export const CANTO = 16
