import type { ReactNode } from 'react'
import { Platform, Text as RNText, type StyleProp, type TextProps, type TextStyle } from 'react-native'
import { type EstiloTexto, type Medida, medidaDe } from './escala'
import { type Cores, useCores } from './tema'

export function Texto({
  estilo = 'corpo',
  tom = 'texto',
  peso,
  numerico,
  style,
  children,
  ...resto
}: TextProps & {
  estilo?: EstiloTexto
  tom?: keyof Cores
  peso?: Medida['fontWeight']
  numerico?: boolean
  style?: StyleProp<TextStyle>
  children?: ReactNode
}) {
  const cores = useCores()
  const medida = medidaDe(estilo, Platform.OS, peso)
  return (
    <RNText
      {...resto}
      style={[medida, { color: cores[tom] }, numerico && { fontVariant: ['tabular-nums'] }, style]}
      maxFontSizeMultiplier={estilo === 'legenda' || estilo === 'nota' ? 1.3 : undefined}
    >
      {children}
    </RNText>
  )
}
