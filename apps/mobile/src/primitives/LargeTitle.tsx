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
import { SAIDA } from './movement'
import { ESPACO, LADO, TOQUE } from './rhythm'
import { Texto } from './TextBlock'
import { useCores } from './theme'
import { Vidro } from './Glass'

const ROLAGEM_ATE_SUMIR = 44

export function useRolagemDoTitulo() {
  const y = useSharedValue(0)
  const aoRolar = useAnimatedScrollHandler((e) => {
    y.value = e.contentOffset.y
  })
  const aoRolarJs = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    y.value = e.nativeEvent.contentOffset.y
  }
  return { y, aoRolar, aoRolarJs }
}

export const ALTURA_DA_BARRA = TOQUE + ESPACO.s * 2

export function TituloGrande({
  titulo,
  legenda,
  y,
}: {
  titulo: string
  legenda?: string
  y: SharedValue<number>
}) {
  const insets = useSafeAreaInsets()
  const estilo = useAnimatedStyle(() => {
    const puxado = Math.min(0, y.value)
    const s = interpolate(puxado, [-120, 0], [1.06, 1], Extrapolation.CLAMP)
    return {
      transform: [{ scale: s }],
      opacity: interpolate(y.value, [0, ROLAGEM_ATE_SUMIR], [1, 0], Extrapolation.CLAMP),
    }
  })
  return (
    <Animated.View
      style={[
        estilos.titulo,
        { paddingTop: insets.top + ALTURA_DA_BARRA },
        estilo,
        { transformOrigin: 'left' },
      ]}
    >
      {legenda ? (
        <Texto estilo="nota" tom="textoFraco" numberOfLines={1}>
          {legenda}
        </Texto>
      ) : null}
      <Texto estilo="tituloGrande" numberOfLines={1}>
        {titulo}
      </Texto>
    </Animated.View>
  )
}

export function BarraDoTitulo({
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
  const cores = useCores()
  const passou = useDerivedValue(() => (y.value > ROLAGEM_ATE_SUMIR ? 1 : 0))
  const fundo = useAnimatedStyle(() => ({
    opacity: withTiming(passou.value, { duration: 200, easing: SAIDA }),
  }))
  const pequeno = useAnimatedStyle(() => ({
    opacity: withTiming(passou.value, { duration: 200, easing: SAIDA }),
    transform: [{ translateY: withTiming(passou.value ? 0 : 4, { duration: 200, easing: SAIDA }) }],
  }))
  return (
    <View
      pointerEvents="box-none"
      style={[estilos.barra, { paddingTop: insets.top, height: insets.top + ALTURA_DA_BARRA }]}
    >
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, fundo]}>
        {Platform.OS === 'ios' ? (
          <Vidro style={[StyleSheet.absoluteFill, { borderWidth: 0 }]} />
        ) : (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: cores.fundo }]} />
        )}
        <View style={[estilos.linha, { backgroundColor: cores.linha }]} />
      </Animated.View>
      <View style={estilos.lado}>{esquerda}</View>
      <Animated.View pointerEvents="none" style={[estilos.meio, pequeno]}>
        <Texto estilo="destaque" numberOfLines={1}>
          {titulo}
        </Texto>
      </Animated.View>
      <View style={[estilos.lado, { alignItems: 'flex-end' }]}>{direita}</View>
    </View>
  )
}

const estilos = StyleSheet.create({
  titulo: { paddingHorizontal: LADO + 4, paddingBottom: ESPACO.m, gap: 2 },
  barra: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: LADO,
  },
  linha: { position: 'absolute', left: 0, right: 0, bottom: 0, height: StyleSheet.hairlineWidth },
  lado: { minWidth: TOQUE, flexDirection: 'row', gap: ESPACO.s, zIndex: 1 },
  meio: { flex: 1, alignItems: 'center', paddingHorizontal: ESPACO.s },
})
