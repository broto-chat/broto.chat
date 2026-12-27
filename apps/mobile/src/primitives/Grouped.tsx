import Ionicons from '@expo/vector-icons/Ionicons'
import { Children, type ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { CORNER, GROUPED_LINE, SIDE, SPACE } from './rhythm'
import { TextBlock } from './TextBlock'
import { useColors, useGrouped } from './theme'

export function Section({
  title,
  footer,
  children,
}: {
  title?: string
  footer?: string
  children: ReactNode
}) {
  const colors = useColors()
  const { cartao } = useGrouped()
  const items = Children.toArray(children).filter(Boolean)
  return (
    <View style={styles.secao}>
      {title ? (
        <TextBlock estilo="subtitulo" peso="600" tom="textoSuave" style={styles.titulo}>
          {title}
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
      {footer ? (
        <TextBlock estilo="nota" tom="textoFraco" style={styles.titulo}>
          {footer}
        </TextBlock>
      ) : null}
    </View>
  )
}

export function GroupedLine({
  label,
  value,
  start,
  onTouch,
  destructive,
  arrow,
}: {
  label: string
  value?: string
  start?: ReactNode
  onTouch?: () => void
  destructive?: boolean
  arrow?: boolean
}) {
  const colors = useColors()
  return (
    <Pressable
      accessibilityRole={onTouch ? 'button' : undefined}
      disabled={!onTouch}
      onPress={onTouch}
      style={({ pressed }) => [styles.linha, pressed && { backgroundColor: colors.elevada }]}
    >
      {start}
      <TextBlock tom={destructive ? 'erro' : 'texto'} style={{ flex: 1 }} numberOfLines={2}>
        {label}
      </TextBlock>
      {value ? (
        <TextBlock tom="textoSuave" numberOfLines={1} style={{ flexShrink: 1, textAlign: 'right' }}>
          {value}
        </TextBlock>
      ) : null}
      {arrow ? <Ionicons name="chevron-forward" size={18} color={colors.textoFraco} /> : null}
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
