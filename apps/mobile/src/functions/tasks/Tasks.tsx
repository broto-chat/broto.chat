import type { Task, TaskState } from '@broto/types'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { Pressable, RefreshControl, SectionList, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { change, readState, useAppState } from '@/client/state'
import { t as tr } from '@/common/i18n'
import { AgentBroto } from '@/primitives/Broto'
import { Empty } from '@/primitives/Empty'
import { LargeTitle, TitleBar, useTitleScroll } from '@/primitives/LargeTitle'
import { taskState } from '@/primitives/labels'
import { RoundButton } from '@/primitives/RoundButton'
import { CORNER, SIDE, SPACE } from '@/primitives/rhythm'
import { ListSkeleton } from '@/primitives/Skeleton'
import { TextBlock } from '@/primitives/TextBlock'
import { useColors } from '@/primitives/theme'
import { when } from '@/primitives/when'

const ORDER: TaskState[] = ['review', 'doing', 'todo', 'done']

export async function reloadTasks() {
  const { cliente, workspaceId } = readState()
  if (!cliente || !workspaceId) return
  const tasks = await cliente.tarefas(workspaceId)
  change((e) => ({ ...e, tarefas: tasks }))
}

export default function Tasks() {
  const colors = useColors()
  const { y, aoRolarJs } = useTitleScroll()
  const insets = useSafeAreaInsets()
  const time = useAppState((e) => e.nomeDoTime)
  const tasks = useAppState((e) => e.tarefas)
  const [read, setRead] = useState(false)
  const agents = useAppState((e) => e.agentes)
  const [relendo, setRelendo] = useState(false)
  useFocusEffect(
    useCallback(() => {
      void reloadTasks()
        .catch(() => {})
        .finally(() => setRead(true))
    }, []),
  )
  const sections = ORDER.map((state) => ({
    titulo: taskState(state),
    data: tasks
      .filter((t) => t.estado === state && !t.arquivada)
      .sort((a, b) => b.atualizadoEm - a.atualizadoEm)
      .slice(0, state === 'done' ? 10 : 100),
  })).filter((s) => s.data.length)

  const line = (t: Task) => {
    const agent = agents.find((a) => a.id === t.agenteId)
    const done = t.plano.filter((i) => i.feito).length
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.titulo}
        onPress={() => router.push({ pathname: '/tarefa/[id]', params: { id: t.id } })}
        style={({ pressed }) => [
          styles.cartao,
          {
            backgroundColor: colors.superficie,
            borderColor: t.estado === 'review' ? colors.atencao : 'transparent',
            opacity: pressed ? 0.85 : 1,
          },
        ]}
      >
        <View style={styles.topo}>
          <TextBlock estilo="destaque" numberOfLines={2} style={{ flex: 1 }}>
            {t.titulo}
          </TextBlock>
          {t.prioridade === 'high' ? (
            <TextBlock estilo="legenda" peso="600" tom="risco">
              ALTA
            </TextBlock>
          ) : null}
        </View>
        {t.plano.length ? (
          <View style={[styles.barra, { backgroundColor: colors.elevada }]}>
            <View
              style={{
                width: `${Math.round((done / t.plano.length) * 100)}%`,
                height: '100%',
                backgroundColor: colors.pronto,
                borderRadius: 2,
              }}
            />
          </View>
        ) : null}
        <View style={styles.topo}>
          {agent ? <AgentBroto agente={agent} tamanho={20} /> : null}
          <TextBlock estilo="nota" tom="textoSuave" style={{ flex: 1 }} numberOfLines={1}>
            {[
              agent?.nome ?? tr('task.noAgent'),
              t.plano.length ? `${done} de ${t.plano.length} passos` : '',
              t.provas.length ? `${t.provas.length} ${t.provas.length === 1 ? 'prova' : 'provas'}` : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </TextBlock>
          <TextBlock estilo="legenda" tom="textoFraco" numerico>
            #{t.numero} · {when(t.atualizadoEm)}
          </TextBlock>
        </View>
      </Pressable>
    )
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.fundo }}>
      <TitleBar
        titulo={tr('tasks.title')}
        y={y}
        esquerda={
          <RoundButton icone="chevron-back" rotulo={tr('common.back')} aoTocar={() => router.back()} />
        }
      />
      <SectionList
        onScroll={aoRolarJs}
        scrollEventThrottle={16}
        sections={sections}
        keyExtractor={(t) => t.id}
        contentContainerStyle={{
          paddingHorizontal: SIDE,
          paddingBottom: insets.bottom + SPACE.xl,
          gap: SPACE.s,
        }}
        ListHeaderComponent={
          <View style={{ marginHorizontal: -SIDE }}>
            <LargeTitle titulo={tr('tasks.title')} legenda={time} y={y} />
          </View>
        }
        stickySectionHeadersEnabled={false}
        refreshControl={
          <RefreshControl
            refreshing={relendo}
            tintColor={colors.textoSuave}
            onRefresh={() => {
              setRelendo(true)
              void reloadTasks()
                .catch(() => {})
                .finally(() => setRelendo(false))
            }}
          />
        }
        ListEmptyComponent={
          read ? (
            <Empty titulo={tr('tasks.empty')} texto={tr('tasks.emptyHint')} />
          ) : (
            <ListSkeleton linhas={4} />
          )
        }
        renderSectionHeader={({ section }) => (
          <TextBlock estilo="destaque" style={styles.secao}>
            {section.titulo} · {section.data.length}
          </TextBlock>
        )}
        renderItem={({ item }) => line(item)}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  cartao: { padding: SIDE, gap: SPACE.s, borderRadius: CORNER, borderCurve: 'continuous', borderWidth: 1 },
  topo: { flexDirection: 'row', alignItems: 'center', gap: SPACE.s },
  barra: { height: 4, borderRadius: 2, overflow: 'hidden' },
  secao: { marginTop: SPACE.l, marginBottom: SPACE.xs },
})
