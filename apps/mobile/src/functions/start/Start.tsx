import type { Agent, Conversation } from '@broto/types'
import Ionicons from '@expo/vector-icons/Ionicons'
import { Redirect, router } from 'expo-router'
import { useMemo, useState } from 'react'
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native'
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { reloadPanel } from '@/client/session'
import { inOrder, useAppState } from '@/client/state'
import { t } from '@/common/i18n'
import { ConversationLine } from '@/primitives/ConversationLine'
import { Empty } from '@/primitives/Empty'
import { FaceWithBadge } from '@/primitives/FaceWithBadge'
import { Glass } from '@/primitives/Glass'
import { LargeTitle, TitleBar, useTitleScroll } from '@/primitives/LargeTitle'
import { agentState } from '@/primitives/labels'
import { PressableView } from '@/primitives/Pressable'
import { RoundButton } from '@/primitives/RoundButton'
import { SIDE, SPACE } from '@/primitives/rhythm'
import { ListSkeleton } from '@/primitives/Skeleton'
import { TextBlock } from '@/primitives/TextBlock'
import { useColors } from '@/primitives/theme'
import { when } from '@/primitives/when'

const ACTIVE = new Set(['waiting', 'working', 'thinking'])
const without = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export default function Start() {
  const colors = useColors()
  const insets = useSafeAreaInsets()
  const entered = useAppState((e) => !!e.cliente)
  const conversations = useAppState((e) => e.conversas)
  const agents = useAppState((e) => e.agentes)
  const time = useAppState((e) => e.nomeDoTime)
  const onAlive = useAppState((e) => e.aoVivo)
  const requests = useAppState((e) => e.aprovacoes.some((a) => a.estado === 'pending' && !a.reservada))
  const { y, aoRolar } = useTitleScroll()
  const [search, setSearch] = useState('')
  const [relendo, setRelendo] = useState(false)

  const agentOf = (c: Conversation) => (c.agenteId ? agents.find((a) => a.id === c.agenteId) : undefined)
  const nameOf = (c: Conversation) => agentOf(c)?.nome ?? (c.tipo === 'channel' ? `#${c.nome}` : c.nome)
  const list = useMemo(() => {
    const q = without(search.trim())
    const all = inOrder(conversations)
    if (!q) return all
    const nome = (c: Conversation) =>
      agents.find((a) => a.id === c.agenteId)?.nome ?? (c.tipo === 'channel' ? `#${c.nome}` : c.nome)
    return all.filter((c) => without(nome(c)).includes(q) || without(c.previa?.texto ?? '').includes(q))
  }, [search, conversations, agents])
  const pinned = useMemo(
    () =>
      agents
        .filter((a) => !a.arquivado)
        .sort(
          (a, b) =>
            Number(ACTIVE.has(b.estado)) - Number(ACTIVE.has(a.estado)) || a.nome.localeCompare(b.nome),
        )
        .slice(0, 12),
    [agents],
  )
  if (!entered) return <Redirect href="/sign-in" />

  const openAgent = (a: Agent) => {
    const c = conversations.find((x) => x.tipo === 'direct' && x.agenteId === a.id)
    if (c) router.push({ pathname: '/conversation/[id]', params: { id: c.id } })
    else router.push({ pathname: '/agent/[id]', params: { id: a.id } })
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.fundo }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <TitleBar
        titulo={t('home.title')}
        y={y}
        esquerda={<RoundButton icone="menu" rotulo={t('home.menu')} aoTocar={() => router.push('/menu')} />}
        direita={
          <RoundButton
            icone="file-tray-outline"
            rotulo={t('home.inbox')}
            ponto={requests}
            aoTocar={() => router.push('/inbox')}
          />
        }
      />
      <Animated.FlatList
        data={list}
        keyExtractor={(c) => c.id}
        onScroll={aoRolar}
        scrollEventThrottle={16}
        keyboardDismissMode="on-drag"
        itemLayoutAnimation={LinearTransition.duration(220)}
        contentContainerStyle={{ paddingBottom: insets.bottom + 96 }}
        refreshControl={
          <RefreshControl
            refreshing={relendo}
            tintColor={colors.textoSuave}
            progressViewOffset={insets.top + 60}
            onRefresh={() => {
              setRelendo(true)
              void reloadPanel().finally(() => setRelendo(false))
            }}
          />
        }
        ListHeaderComponent={
          <>
            <LargeTitle titulo={t('home.title')} legenda={time} y={y} />
            {!onAlive ? (
              <Animated.View entering={FadeIn} exiting={FadeOut} style={styles.fora}>
                <View style={[styles.pontinho, { backgroundColor: colors.atencao }]} />
                <TextBlock estilo="nota" tom="textoSuave">
                  {t('home.reconnecting')}
                </TextBlock>
              </Animated.View>
            ) : null}
            {!search && pinned.length ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.fixados}
              >
                {pinned.map((a, i) => (
                  <Animated.View key={a.id} entering={FadeIn.delay(i * 30).duration(260)}>
                    <PressableView
                      accessibilityRole="button"
                      accessibilityLabel={`${a.nome}, ${agentState(a.estado).texto}`}
                      onPress={() => openAgent(a)}
                      vibra
                      escala={0.94}
                      style={styles.fixado}
                    >
                      <FaceWithBadge
                        agente={a}
                        tamanho={70}
                        naoLidas={
                          conversations.find((c) => c.tipo === 'direct' && c.agenteId === a.id)?.naoLidas ?? 0
                        }
                      />
                      <TextBlock
                        estilo="nomeFixado"
                        numberOfLines={1}
                        style={{ maxWidth: 76, textAlign: 'center' }}
                      >
                        {a.nome}
                      </TextBlock>
                    </PressableView>
                  </Animated.View>
                ))}
              </ScrollView>
            ) : null}
            {list.length ? (
              <TextBlock estilo="destaque" style={styles.secao}>
                {search ? t('home.results') : t('home.recent')}
              </TextBlock>
            ) : null}
          </>
        }
        ListEmptyComponent={
          search ? (
            <Empty titulo={t('home.noMatch')} texto={t('home.noMatchHint')} />
          ) : time ? (
            <Empty titulo={t('home.empty')} texto={t('home.emptyHint')} />
          ) : (
            <ListSkeleton />
          )
        }
        renderItem={({ item: c, index }) => {
          const agent = agentOf(c)
          const state = agent ? agentState(agent.estado) : null
          const working = agent && ACTIVE.has(agent.estado)
          return (
            <ConversationLine
              ordem={index}
              agente={agent}
              nome={nameOf(c)}
              detalhe={agent?.funcao}
              hora={when(c.ultimaEm ?? c.criadoEm)}
              naoLidas={c.naoLidas ?? 0}
              rotulo={`${nameOf(c)}${c.naoLidas ? `, ${t('home.unread', { n: c.naoLidas })}` : ''}`}
              aoTocar={() => router.push({ pathname: '/conversation/[id]', params: { id: c.id } })}
              previa={
                working && state ? (
                  <TextBlock estilo="detalheConversa" tom={state.papel} numberOfLines={1}>
                    {agent.atividade || state.texto}
                  </TextBlock>
                ) : (
                  c.previa?.texto || c.descricao || ' '
                )
              }
            />
          )
        }}
      />
      <View pointerEvents="box-none" style={[styles.pe, { paddingBottom: Math.max(insets.bottom, SPACE.m) }]}>
        <Glass style={styles.busca}>
          <Ionicons name="search" size={19} color={colors.textoFraco} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={t('home.search')}
            placeholderTextColor={colors.textoFraco}
            accessibilityLabel={t('home.search')}
            returnKeyType="search"
            style={[styles.entrada, { color: colors.texto }]}
          />
          {search ? (
            <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(160)}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('home.clearSearch')}
                onPress={() => setSearch('')}
                hitSlop={10}
              >
                <Ionicons name="close-circle" size={20} color={colors.textoFraco} />
              </Pressable>
            </Animated.View>
          ) : null}
        </Glass>
      </View>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  fora: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SIDE + 4,
    paddingBottom: SPACE.s,
  },
  pontinho: { width: 6, height: 6, borderRadius: 3 },
  fixados: { paddingHorizontal: SIDE, gap: SPACE.m, paddingVertical: SPACE.s },
  fixado: { alignItems: 'center', gap: 6, width: 76 },
  secao: { paddingHorizontal: SIDE + 4, paddingTop: SPACE.xl, paddingBottom: SPACE.xs },
  pe: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: SIDE },
  busca: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.s,
    height: 52,
    borderRadius: 26,
    paddingHorizontal: SIDE,
  },
  entrada: { flex: 1, fontSize: 17, height: 52, outlineWidth: 0 },
})
