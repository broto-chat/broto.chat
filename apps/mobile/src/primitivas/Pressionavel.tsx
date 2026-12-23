import * as Haptics from 'expo-haptics'
import type { ReactNode } from 'react'
import { Platform, Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated'
import { MOLA_TOQUE } from './movimento'

const AnimatedPressable = Animated.createAnimatedComponent(Pressable)

export function Pressionavel({
  children,
  style,
  escala = 0.97,
  vibra,
  onPress,
  ...resto
}: Omit<PressableProps, 'style' | 'children'> & {
  children: ReactNode
  style?: StyleProp<ViewStyle>
  escala?: number
  vibra?: boolean
}) {
  const s = useSharedValue(1)
  const menos = useReducedMotion()
  const estilo = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }))
  return (
    <AnimatedPressable
      {...resto}
      onPressIn={(e) => {
        if (!menos) s.value = withSpring(escala, MOLA_TOQUE)
        resto.onPressIn?.(e)
      }}
      onPressOut={(e) => {
        s.value = withSpring(1, MOLA_TOQUE)
        resto.onPressOut?.(e)
      }}
      onPress={(e) => {
        if (vibra && Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft)
        onPress?.(e)
      }}
      style={[style, estilo]}
    >
      {children}
    </AnimatedPressable>
  )
}
