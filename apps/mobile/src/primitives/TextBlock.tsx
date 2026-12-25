import type { ReactNode } from 'react'
import { Platform, Text as RNText, type StyleProp, type TextProps, type TextStyle } from 'react-native'
import { type EstiloTexto, type Measure, measureOf } from './scale'
import { type Colors, useColors } from './theme'

export function TextBlock({
  estilo = 'corpo',
  tom = 'texto',
  peso,
  numerico,
  style,
  children,
  ...resto
}: TextProps & {
  estilo?: EstiloTexto
  tom?: keyof Colors
  peso?: Measure['fontWeight']
  numerico?: boolean
  style?: StyleProp<TextStyle>
  children?: ReactNode
}) {
  const colors = useColors()
  const measure = measureOf(estilo, Platform.OS, peso)
  return (
    <RNText
      {...resto}
      style={[measure, { color: colors[tom] }, numerico && { fontVariant: ['tabular-nums'] }, style]}
      maxFontSizeMultiplier={estilo === 'legenda' || estilo === 'nota' ? 1.3 : undefined}
    >
      {children}
    </RNText>
  )
}
