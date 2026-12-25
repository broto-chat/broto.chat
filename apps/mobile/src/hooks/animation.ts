import { useRef } from 'react'
import { Animated } from 'react-native'
import {
  type SharedValue,
  type WithSpringConfig,
  type WithTimingConfig,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { useSync } from './internal'

export function startPulse(value: Animated.Value, from: number, until: number, ms: number) {
  const a = Animated.loop(
    Animated.sequence([
      Animated.timing(value, { toValue: until, duration: ms, useNativeDriver: true }),
      Animated.timing(value, { toValue: from, duration: ms, useNativeDriver: true }),
    ]),
  )
  a.start()
  return () => a.stop()
}

export function usePulse(from: number, until: number, ms: number) {
  const value = useRef(new Animated.Value(from)).current
  useSync(() => startPulse(value, from, until, ms), [value, from, until, ms])
  return value
}

export function useSpringUntil(value: SharedValue<number>, target: number, spring: WithSpringConfig) {
  useSync(() => {
    value.value = withSpring(target, spring)
  }, [value, target])
}

export function useTransitionUntil(value: SharedValue<number>, target: number, options: WithTimingConfig) {
  useSync(() => {
    value.value = withTiming(target, options)
  }, [value, target, options.duration])
}
