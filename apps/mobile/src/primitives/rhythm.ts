import { Platform } from 'react-native'

export const SIDE = 16
export const SPACE = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32 } as const
const android = Platform.OS === 'android'
export const TOUCH = android ? 48 : 44
export const GROUPED_LINE = android ? 56 : 52
export const AVATAR_LIST = 40
export const LIST_LINE = 72
export const DIVIDER_START = SIDE + AVATAR_LIST + SPACE.m
export const CORNER = 16
