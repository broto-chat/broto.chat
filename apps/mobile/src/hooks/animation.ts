import { useRef } from 'react'
import { Animated } from 'react-native'
import {
  type SharedValue,
  type WithSpringConfig,
  type WithTimingConfig,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { useSincroniza } from './internal'

export function comecaPulso(valor: Animated.Value, de: number, ate: number, ms: number) {
  const a = Animated.loop(
    Animated.sequence([
      Animated.timing(valor, { toValue: ate, duration: ms, useNativeDriver: true }),
      Animated.timing(valor, { toValue: de, duration: ms, useNativeDriver: true }),
    ]),
  )
  a.start()
  return () => a.stop()
}

export function usePulso(de: number, ate: number, ms: number) {
  const valor = useRef(new Animated.Value(de)).current
  useSincroniza(() => comecaPulso(valor, de, ate, ms), [valor, de, ate, ms])
  return valor
}

export function useMolaAte(valor: SharedValue<number>, alvo: number, mola: WithSpringConfig) {
  useSincroniza(() => {
    valor.value = withSpring(alvo, mola)
  }, [valor, alvo])
}

export function useTransicaoAte(valor: SharedValue<number>, alvo: number, opcoes: WithTimingConfig) {
  useSincroniza(() => {
    valor.value = withTiming(alvo, opcoes)
  }, [valor, alvo, opcoes.duration])
}
