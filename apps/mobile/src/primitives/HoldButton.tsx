import { dark } from '@broto/tokens'
import { translate } from '@broto/types'
import * as Haptics from 'expo-haptics'
import { useRef, useState } from 'react'
import { Animated, Easing, Platform, Pressable, StyleSheet } from 'react-native'
import { TOQUE } from './rhythm'
import { Texto } from './TextBlock'
import { useCores } from './theme'

export function BotaoSegurar({
  rotulo,
  ms,
  aoCompletar,
  desligado,
}: {
  rotulo: string
  ms: number
  aoCompletar: (segurouMs: number) => void
  desligado?: boolean
}) {
  const cores = useCores()
  const progresso = useRef(new Animated.Value(0)).current
  const inicio = useRef(0)
  const [segurando, setSegurando] = useState(false)
  const nativo = Platform.OS !== 'web'

  const comeca = () => {
    inicio.current = Date.now()
    setSegurando(true)
    if (nativo) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
    Animated.timing(progresso, {
      toValue: 1,
      duration: ms,
      easing: Easing.linear,
      useNativeDriver: false,
    }).start(({ finished }) => {
      if (!finished) return
      if (nativo) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      aoCompletar(Date.now() - inicio.current)
    })
  }
  const solta = () => {
    setSegurando(false)
    progresso.stopAnimation()
    Animated.timing(progresso, { toValue: 0, duration: 150, useNativeDriver: false }).start()
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      accessibilityHint={translate('hold.hint')}
      disabled={desligado}
      onPressIn={comeca}
      onPressOut={solta}
      style={[estilos.botao, { backgroundColor: cores.elevada }]}
    >
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundColor: cores.atencao,
            width: progresso.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
          },
        ]}
      />
      <Texto estilo="destaque" style={{ color: segurando ? dark.fundo : cores.texto }}>
        {segurando ? 'Continue segurando…' : rotulo}
      </Texto>
    </Pressable>
  )
}

const estilos = StyleSheet.create({
  botao: {
    flex: 1,
    minHeight: Math.max(TOQUE, 50),
    borderRadius: 14,
    borderCurve: 'continuous',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
})
