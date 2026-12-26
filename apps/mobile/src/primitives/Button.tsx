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
  rotulo,
  aoTocar,
  tipo = 'principal',
  ocupado,
  desligado,
  icone,
  flex,
}: {
  rotulo: string
  aoTocar: () => void
  tipo?: Type
  ocupado?: boolean
  desligado?: boolean
  icone?: ReactNode
  flex?: boolean
}) {
  const colors = useColors()
  const c = COLOR[tipo]
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      accessibilityState={{ disabled: !!desligado, busy: !!ocupado }}
      disabled={desligado || ocupado}
      onPress={aoTocar}
      style={({ pressed }) => [
        styles.botao,
        flex && { flex: 1 },
        {
          backgroundColor: c.fundo ? colors[c.fundo] : 'transparent',
          borderColor: c.borda ? colors[c.borda] : 'transparent',
          borderWidth: c.borda ? 1 : 0,
          opacity: desligado ? 0.4 : pressed ? 0.75 : 1,
        },
      ]}
    >
      {ocupado ? <ActivityIndicator color={colors[c.tinta]} /> : icone}
      {ocupado ? null : (
        <TextBlock estilo="destaque" tom={c.tinta}>
          {rotulo}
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
