import type { Agent } from '@broto/types'
import { StyleSheet, View } from 'react-native'
import Animated, { ZoomIn, ZoomOut } from 'react-native-reanimated'
import { AgentBroto } from './Broto'
import { TextBlock } from './TextBlock'
import { useColors } from './theme'

export function FaceWithBadge({
  agent,
  size,
  unread = 0,
  background,
}: {
  agent?: Pick<Agent, 'id' | 'cor' | 'estado' | 'expressao' | 'chapeu'>
  size: number
  unread?: number
  background?: string
}) {
  const colors = useColors()
  const anel = background ?? colors.fundo
  const waiting = agent?.estado === 'waiting'
  const badge = Math.min(22, Math.round(size * 0.36))
  return (
    <View style={{ width: size, height: size }}>
      {agent ? (
        <AgentBroto agent={agent} size={size} />
      ) : (
        <View
          style={[
            styles.canal,
            { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.elevada },
          ]}
        >
          <TextBlock estilo="titulo2" tom="textoSuave">
            #
          </TextBlock>
        </View>
      )}
      {unread > 0 ? (
        <Animated.View
          entering={ZoomIn.duration(220)}
          exiting={ZoomOut.duration(160)}
          style={[
            styles.selo,
            {
              minWidth: badge + 6,
              height: badge + 6,
              borderRadius: (badge + 6) / 2,
              backgroundColor: colors.erro,
              borderColor: anel,
            },
          ]}
        >
          <TextBlock
            estilo="legenda"
            peso="700"
            numerico
            style={{ color: colors.sobreAcento, fontSize: 12, lineHeight: 14 }}
          >
            {unread > 99 ? '99+' : unread}
          </TextBlock>
        </Animated.View>
      ) : waiting ? (
        <Animated.View
          entering={ZoomIn.duration(220)}
          style={[styles.ponto, { backgroundColor: colors.atencao, borderColor: anel }]}
        />
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  canal: { alignItems: 'center', justifyContent: 'center' },
  selo: {
    position: 'absolute',
    top: -2,
    right: -4,
    paddingHorizontal: 5,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ponto: {
    position: 'absolute',
    bottom: 1,
    right: 1,
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 3,
  },
})
