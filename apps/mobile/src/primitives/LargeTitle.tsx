import type { ReactNode } from 'react'
import { type NativeScrollEvent, type NativeSyntheticEvent, Platform, StyleSheet, View } from 'react-native'
import Animated, {
  Extrapolation,
  interpolate,
  type SharedValue,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Glass } from './Glass'
import { OUTPUT } from './movement'
import { SIDE, SPACE, TOUCH } from './rhythm'
import { TextBlock } from './TextBlock'
import { useColors } from './theme'

const SCROLL_UNTIL_VANISH = 44

export function useTitleScroll() {
  const y = useSharedValue(0)
  const onScroll = useAnimatedScrollHandler((e) => {
    y.value = e.contentOffset.y
  })
  const onScrollJs = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    y.value = e.nativeEvent.contentOffset.y
  }
  return { y, aoRolar: onScroll, aoRolarJs: onScrollJs }
}

export const BAR_HEIGHT = TOUCH + SPACE.s * 2

export function LargeTitle({
  titulo,
  legenda,
  y,
}: {
  titulo: string
  legenda?: string
  y: SharedValue<number>
}) {
  const insets = useSafeAreaInsets()
  const style = useAnimatedStyle(() => {
    const puxado = Math.min(0, y.value)
    const s = interpolate(puxado, [-120, 0], [1.06, 1], Extrapolation.CLAMP)
    return {
      transform: [{ scale: s }],
      opacity: interpolate(y.value, [0, SCROLL_UNTIL_VANISH], [1, 0], Extrapolation.CLAMP),
    }
  })
  return (
    <Animated.View
      style={[styles.titulo, { paddingTop: insets.top + BAR_HEIGHT }, style, { transformOrigin: 'left' }]}
    >
      {legenda ? (
        <TextBlock estilo="nota" tom="textoFraco" numberOfLines={1}>
          {legenda}
        </TextBlock>
      ) : null}
      <TextBlock estilo="tituloGrande" numberOfLines={1}>
        {titulo}
      </TextBlock>
    </Animated.View>
  )
}

export function TitleBar({
  titulo,
  y,
  esquerda,
  direita,
}: {
  titulo: string
  y: SharedValue<number>
  esquerda?: ReactNode
  direita?: ReactNode
}) {
  const insets = useSafeAreaInsets()
  const colors = useColors()
  const passed = useDerivedValue(() => (y.value > SCROLL_UNTIL_VANISH ? 1 : 0))
  const backgroundStyle = useAnimatedStyle(() => ({
    opacity: withTiming(passed.value, { duration: 200, easing: OUTPUT }),
  }))
  const small = useAnimatedStyle(() => ({
    opacity: withTiming(passed.value, { duration: 200, easing: OUTPUT }),
    transform: [{ translateY: withTiming(passed.value ? 0 : 4, { duration: 200, easing: OUTPUT }) }],
  }))
  return (
    <View
      pointerEvents="box-none"
      style={[styles.barra, { paddingTop: insets.top, height: insets.top + BAR_HEIGHT }]}
    >
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, backgroundStyle]}>
        {Platform.OS === 'ios' ? (
          <Glass style={[StyleSheet.absoluteFill, { borderWidth: 0 }]} />
        ) : (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.fundo }]} />
        )}
        <View style={[styles.linha, { backgroundColor: colors.linha }]} />
      </Animated.View>
      <View style={styles.lado}>{esquerda}</View>
      <Animated.View pointerEvents="none" style={[styles.meio, small]}>
        <TextBlock estilo="destaque" numberOfLines={1}>
          {titulo}
        </TextBlock>
      </Animated.View>
      <View style={[styles.lado, { alignItems: 'flex-end' }]}>{direita}</View>
    </View>
  )
}

const styles = StyleSheet.create({
  titulo: { paddingHorizontal: SIDE + 4, paddingBottom: SPACE.m, gap: 2 },
  barra: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SIDE,
  },
  linha: { position: 'absolute', left: 0, right: 0, bottom: 0, height: StyleSheet.hairlineWidth },
  lado: { minWidth: TOUCH, flexDirection: 'row', gap: SPACE.s, zIndex: 1 },
  meio: { flex: 1, alignItems: 'center', paddingHorizontal: SPACE.s },
})
