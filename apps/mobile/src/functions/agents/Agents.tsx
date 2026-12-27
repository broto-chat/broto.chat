import { router } from 'expo-router'
import { SectionList, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useAppState } from '@/client/state'
import { t } from '@/common/i18n'
import { ConversationLine } from '@/primitives/ConversationLine'
import { Empty } from '@/primitives/Empty'
import { LargeTitle, TitleBar, useTitleScroll } from '@/primitives/LargeTitle'
import { agentState } from '@/primitives/labels'
import { RoundButton } from '@/primitives/RoundButton'
import { SIDE, SPACE } from '@/primitives/rhythm'
import { TextBlock } from '@/primitives/TextBlock'
import { useColors } from '@/primitives/theme'

const ACTIVE = new Set(['waiting', 'working', 'thinking', 'failed'])

export default function Agents() {
  const colors = useColors()
  const insets = useSafeAreaInsets()
  const { y, aoRolarJs } = useTitleScroll()
  const time = useAppState((e) => e.nomeDoTime)
  const agents = useAppState((e) => e.agentes)
  const conversations = useAppState((e) => e.conversas)
  const list = agents.filter((a) => !a.arquivado).sort((a, b) => a.nome.localeCompare(b.nome))
  const now = list.filter((a) => ACTIVE.has(a.estado))
  const rest = list.filter((a) => !ACTIVE.has(a.estado))
  const sections = [
    ...(now.length ? [{ titulo: t('agents.now'), data: now }] : []),
    ...(rest.length ? [{ titulo: t('agents.team'), data: rest }] : []),
  ]
  return (
    <View style={{ flex: 1, backgroundColor: colors.fundo }}>
      <TitleBar
        title={t('agents.title')}
        y={y}
        left={<RoundButton icon="chevron-back" label={t('common.back')} onTouch={() => router.back()} />}
      />
      <SectionList
        sections={sections}
        keyExtractor={(a) => a.id}
        onScroll={aoRolarJs}
        scrollEventThrottle={16}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ paddingBottom: insets.bottom + SPACE.xl }}
        ListHeaderComponent={<LargeTitle title={t('agents.title')} legenda={time} y={y} />}
        ListEmptyComponent={<Empty title={t('agents.empty')} text={t('agents.emptyHint')} />}
        renderSectionHeader={({ section }) => (
          <TextBlock estilo="destaque" style={styles.secao}>
            {section.titulo}
          </TextBlock>
        )}
        renderItem={({ item: a, index }) => {
          const e = agentState(a.estado)
          return (
            <ConversationLine
              order={index}
              agent={a}
              name={a.nome}
              detail={a.funcao}
              unread={conversations.find((c) => c.tipo === 'direct' && c.agenteId === a.id)?.naoLidas ?? 0}
              label={`${a.nome}, ${e.texto}`}
              onTouch={() => router.push({ pathname: '/agent/[id]', params: { id: a.id } })}
              preview={
                <TextBlock estilo="detalheConversa" tom={e.papel} numberOfLines={1}>
                  {a.atividade && a.estado !== 'idle' ? a.atividade : e.texto}
                </TextBlock>
              }
            />
          )
        }}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  secao: { paddingHorizontal: SIDE + 4, paddingTop: SPACE.xl, paddingBottom: SPACE.xs },
})
