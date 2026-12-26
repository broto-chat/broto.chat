import { dark } from '@broto/tokens'
import { translate } from '@broto/types'
import * as Haptics from 'expo-haptics'
import { useRef, useState } from 'react'
import { Animated, Easing, Platform, Pressable, StyleSheet } from 'react-native'
import { TOUCH } from './rhythm'
import { TextBlock } from './TextBlock'
import { useColors } from './theme'

export function HoldButton({
  rotulo,
  ms,
  aoCompletar,
  desligado,
}: {
  rotulo: string
  ms: number
  aoCompletar: (heldMs: number) => void
  desligado?: boolean
}) {
  const colors = useColors()
  const progress = useRef(new Animated.Value(0)).current
  const inicio = useRef(0)
  const [holding, setHolding] = useState(false)
  const native = Platform.OS !== 'web'

  const comeca = () => {
    inicio.current = Date.now()
    setHolding(true)
    if (native) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
    Animated.timing(progress, {
      toValue: 1,
      duration: ms,
      easing: Easing.linear,
      useNativeDriver: false,
    }).start(({ finished }) => {
      if (!finished) return
      if (native) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      aoCompletar(Date.now() - inicio.current)
    })
  }
  const drop = () => {
    setHolding(false)
    progress.stopAnimation()
    Animated.timing(progress, { toValue: 0, duration: 150, useNativeDriver: false }).start()
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      accessibilityHint={translate('hold.hint')}
      disabled={desligado}
      onPressIn={comeca}
      onPressOut={drop}
      style={[styles.botao, { backgroundColor: colors.elevada }]}
    >
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundColor: colors.atencao,
            width: progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
          },
        ]}
      />
      <TextBlock estilo="destaque" style={{ color: holding ? dark.fundo : colors.texto }}>
        {holding ? 'Continue segurando…' : rotulo}
      </TextBlock>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  botao: {
    flex: 1,
    minHeight: Math.max(TOUCH, 50),
    borderRadius: 14,
    borderCurve: 'continuous',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
})
