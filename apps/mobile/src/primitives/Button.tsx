import type { ReactNode } from 'react'
import { ActivityIndicator, Pressable, StyleSheet } from 'react-native'
import { SPACE, TOUCH } from './rhythm'
import { TextBlock } from './TextBlock'
import { type Colors, useColors } from './theme'

type Type = 'principal' | 'tonal' | 'contorno' | 'destrutivo'

const COLOR: Record<Type, { fundo: keyof Colors | null; tinta: keyof Colors; borda?: keyof Colors }> = {
  principal: { fundo: 'principal', tinta: 'sobrePrincipal' },
  tonal: { fundo: 'elevada', tinta: 'texto' },
  contorno: { fundo: null, tinta: 'texto', borda: 'linhaCampo' },
  destrutivo: { fundo: 'elevada', tinta: 'erro' },
}

export function Button({
  label,
  onTouch,
  type = 'principal',
  busy,
  disabled,
  icon,
  flex,
}: {
  label: string
  onTouch: () => void
  type?: Type
  busy?: boolean
  disabled?: boolean
  icon?: ReactNode
  flex?: boolean
}) {
  const colors = useColors()
  const c = COLOR[type]
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, busy: !!busy }}
      disabled={disabled || busy}
      onPress={onTouch}
      style={({ pressed }) => [
        styles.botao,
        flex && { flex: 1 },
        {
          backgroundColor: c.fundo ? colors[c.fundo] : 'transparent',
          borderColor: c.borda ? colors[c.borda] : 'transparent',
          borderWidth: c.borda ? 1 : 0,
          opacity: disabled ? 0.4 : pressed ? 0.75 : 1,
        },
      ]}
    >
      {busy ? <ActivityIndicator color={colors[c.tinta]} /> : icon}
      {busy ? null : (
        <TextBlock estilo="destaque" tom={c.tinta}>
          {label}
        </TextBlock>
      )}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  botao: {
    minHeight: Math.max(TOUCH, 50),
    borderRadius: 14,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACE.s,
    paddingHorizontal: SPACE.l,
  },
})
