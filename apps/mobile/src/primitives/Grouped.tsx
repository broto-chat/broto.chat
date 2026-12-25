import Ionicons from '@expo/vector-icons/Ionicons'
import { Children, type ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { CORNER, GROUPED_LINE, SIDE, SPACE } from './rhythm'
import { TextBlock } from './TextBlock'
import { useColors, useGrouped } from './theme'

export function Section({
  titulo,
  rodape,
  children,
}: {
  titulo?: string
  rodape?: string
  children: ReactNode
}) {
  const colors = useColors()
  const { cartao } = useGrouped()
  const items = Children.toArray(children).filter(Boolean)
  return (
    <View style={styles.secao}>
      {titulo ? (
        <TextBlock estilo="subtitulo" peso="600" tom="textoSuave" style={styles.titulo}>
          {titulo}
        </TextBlock>
      ) : null}
      <View style={[styles.cartao, { backgroundColor: cartao }]}>
        {items.map((item, i) => (
          <View key={i}>
            {i > 0 ? <View style={[styles.divisoria, { backgroundColor: colors.linha }]} /> : null}
            {item}
          </View>
        ))}
      </View>
      {rodape ? (
        <TextBlock estilo="nota" tom="textoFraco" style={styles.titulo}>
          {rodape}
        </TextBlock>
      ) : null}
    </View>
  )
}

export function GroupedLine({
  rotulo,
  valor,
  inicio,
  aoTocar,
  destrutiva,
  seta,
}: {
  rotulo: string
  valor?: string
  inicio?: ReactNode
  aoTocar?: () => void
  destrutiva?: boolean
  seta?: boolean
}) {
  const colors = useColors()
  return (
    <Pressable
      accessibilityRole={aoTocar ? 'button' : undefined}
      disabled={!aoTocar}
      onPress={aoTocar}
      style={({ pressed }) => [styles.linha, pressed && { backgroundColor: colors.elevada }]}
    >
      {inicio}
      <TextBlock tom={destrutiva ? 'erro' : 'texto'} style={{ flex: 1 }} numberOfLines={2}>
        {rotulo}
      </TextBlock>
      {valor ? (
        <TextBlock tom="textoSuave" numberOfLines={1} style={{ flexShrink: 1, textAlign: 'right' }}>
          {valor}
        </TextBlock>
      ) : null}
      {seta ? <Ionicons name="chevron-forward" size={18} color={colors.textoFraco} /> : null}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  secao: { gap: SPACE.xs + 2 },
  titulo: { paddingHorizontal: SIDE },
  cartao: { borderRadius: CORNER, overflow: 'hidden', borderCurve: 'continuous' },
  divisoria: { height: StyleSheet.hairlineWidth, marginLeft: SIDE },
  linha: {
    minHeight: GROUPED_LINE,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.m,
    paddingHorizontal: SIDE,
    paddingVertical: 10,
  },
})
