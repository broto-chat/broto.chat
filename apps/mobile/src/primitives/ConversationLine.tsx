import type { Agent } from '@broto/types'
import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, { FadeInDown } from 'react-native-reanimated'
import { FaceWithBadge } from './FaceWithBadge'
import { OUTPUT } from './movement'
import { PressableView } from './Pressable'
import { SIDE, SPACE } from './rhythm'
import { TextBlock } from './TextBlock'

export const LINE_FACE = 60

export function ConversationLine({
  agent,
  name: nome,
  detail: detalhe,
  hour,
  preview,
  unread = 0,
  order = 0,
  onTouch,
  label,
}: {
  agent?: Pick<Agent, 'id' | 'cor' | 'estado' | 'expressao' | 'chapeu'>
  name: string
  detail?: string
  hour?: string
  preview: ReactNode
  unread?: number
  order?: number
  onTouch: () => void
  label?: string
}) {
  return (
    <Animated.View
      entering={FadeInDown.duration(260)
        .delay(Math.min(order, 10) * 24)
        .easing(OUTPUT)
        .withInitialValues({ opacity: 0, transform: [{ translateY: 8 }] })}
    >
      <PressableView
        accessibilityRole="button"
        accessibilityLabel={label ?? nome}
        onPress={onTouch}
        escala={0.985}
        style={styles.linha}
      >
        <FaceWithBadge agent={agent} size={LINE_FACE} unread={unread} />
        <View style={styles.meio}>
          <View style={styles.topo}>
            <View style={styles.nomes}>
              <TextBlock estilo="nomeConversa" numberOfLines={1} style={{ flexShrink: 1 }}>
                {nome}
              </TextBlock>
              {detalhe ? (
                <TextBlock estilo="detalheConversa" tom="textoFraco" numberOfLines={1} style={styles.detalhe}>
                  {detalhe}
                </TextBlock>
              ) : null}
            </View>
            {hour ? (
              <TextBlock estilo="horaConversa" tom={unread ? 'texto' : 'textoFraco'} numerico>
                {hour}
              </TextBlock>
            ) : null}
          </View>
          {typeof preview === 'string' ? (
            <TextBlock estilo="detalheConversa" tom={unread ? 'texto' : 'textoSuave'} numberOfLines={1}>
              {preview}
            </TextBlock>
          ) : (
            preview
          )}
        </View>
      </PressableView>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  linha: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.m + 2,
    paddingHorizontal: SIDE,
    paddingVertical: SPACE.s,
    minHeight: 76,
  },
  meio: { flex: 1, minWidth: 0, gap: 1 },
  topo: { flexDirection: 'row', alignItems: 'baseline', gap: SPACE.s },
  nomes: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'baseline', gap: 6, overflow: 'hidden' },
  detalhe: { flexGrow: 1, flexBasis: 0, minWidth: 64 },
})
