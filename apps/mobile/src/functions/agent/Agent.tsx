import type { Run } from '@broto/types'
import Ionicons from '@expo/vector-icons/Ionicons'
import { router, Stack, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { readState, useAppState } from '@/client/state'
import { t } from '@/common/i18n'
import { useLoad } from '@/hooks/load'
import { AgentBroto } from '@/primitives/Broto'
import { Button } from '@/primitives/Button'
import { GroupedLine, Section } from '@/primitives/Grouped'
import { agentState, runState } from '@/primitives/labels'
import { SIDE, SPACE } from '@/primitives/rhythm'
import { TextBlock } from '@/primitives/TextBlock'
import { useColors, useGrouped } from '@/primitives/theme'
import { when } from '@/primitives/when'

export default function AgentDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const colors = useColors()
  const grouped = useGrouped()
  const agent = useAppState((e) => e.agentes.find((a) => a.id === id))
  const conversation = useAppState((e) => e.conversas.find((c) => c.tipo === 'direct' && c.agenteId === id))
  const [runs, setRuns] = useState<Run[] | null>(null)
  useLoad(() => {
    const { cliente, workspaceId } = readState()
    if (!cliente || !workspaceId || !id) return
    void cliente
      .agente(workspaceId, id)
      .then((r) => setRuns(r.execucoes))
      .catch(() => setRuns([]))
  }, [id])
  if (!agent) return null
  const e = agentState(agent.estado)
  return (
    <ScrollView
      style={{ backgroundColor: grouped.pagina }}
      contentContainerStyle={styles.tela}
      contentInsetAdjustmentBehavior="automatic"
    >
      <Stack.Screen options={{ title: '' }} />
      <View style={styles.topo}>
        <AgentBroto agente={agent} tamanho={112} interativo />
        <TextBlock estilo="titulo1">{agent.nome}</TextBlock>
        <TextBlock estilo="corpo" tom="textoSuave" style={{ textAlign: 'center' }}>
          {agent.funcao}
        </TextBlock>
        <View style={[styles.estado, { backgroundColor: grouped.cartao }]}>
          <View style={[styles.ponto, { backgroundColor: colors[e.papel] }]} />
          <TextBlock estilo="nota" tom="textoSuave" numberOfLines={1}>
            {agent.atividade && agent.estado !== 'idle' ? `${e.texto} · ${agent.atividade}` : e.texto}
          </TextBlock>
        </View>
      </View>
      <View style={styles.acoes}>
        {conversation ? (
          <Button
            flex
            rotulo={t('agent.chat')}
            icone={<Ionicons name="chatbubble" size={18} color={colors.sobrePrincipal} />}
            aoTocar={() =>
              router.replace({ pathname: '/conversation/[id]', params: { id: conversation.id } })
            }
          />
        ) : null}
        {agent.maquinaId ? (
          <Button
            flex
            tipo="tonal"
            rotulo={t('agent.viewScreen')}
            icone={<Ionicons name="desktop-outline" size={18} color={colors.texto} />}
            aoTocar={() => router.replace({ pathname: '/screen/[agent]', params: { agent: agent.id } })}
          />
        ) : null}
      </View>
      <Section titulo={t('agent.recent')}>
        {runs === null ? (
          <GroupedLine rotulo={t('common.loading')} />
        ) : runs.length ? (
          runs.slice(0, 12).map((x) => {
            const st = runState(x.estado)
            return (
              <View key={x.id} style={styles.exec}>
                <View style={[styles.ponto, { backgroundColor: colors[st.papel] }]} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <TextBlock numberOfLines={1}>{x.titulo || t('agent.work')}</TextBlock>
                  <TextBlock estilo="nota" tom="textoFraco">
                    {st.texto} · {when(x.atualizadoEm)}
                  </TextBlock>
                </View>
              </View>
            )
          })
        ) : (
          <GroupedLine rotulo={t('agent.noWork')} />
        )}
      </Section>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  tela: { padding: SIDE, gap: SPACE.xl, paddingBottom: SPACE.xxl },
  topo: { alignItems: 'center', gap: SPACE.xs },
  estado: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SPACE.m,
    paddingVertical: 6,
    borderRadius: 999,
    marginTop: SPACE.s,
    maxWidth: '90%',
  },
  ponto: { width: 8, height: 8, borderRadius: 4 },
  acoes: { flexDirection: 'row', gap: SPACE.s },
  exec: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.m,
    paddingHorizontal: SIDE,
    paddingVertical: 10,
    minHeight: 56,
  },
})
