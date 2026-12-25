import { createTyping, sendWithGesture } from '@broto/mascot/comportamento'
import { nameColors } from '@broto/tokens'
import type { Message } from '@broto/types'
import Ionicons from '@expo/vector-icons/Ionicons'
import { router, useLocalSearchParams } from 'expo-router'
import { useMemo, useRef, useState } from 'react'
import { KeyboardAvoidingView, Platform, StyleSheet, TextInput, useColorScheme, View } from 'react-native'
import Animated, {
  FadeIn,
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  ZoomIn,
  ZoomOut,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { openConversation } from '@/client/session'
import { change, readState, useAppState } from '@/client/state'
import { t } from '@/common/i18n'
import { useSpringUntil } from '@/hooks/animation'
import { useOnOpenConversation, useTyping } from '@/hooks/conversation'
import { AgentBroto, acorda, reage } from '@/primitives/Broto'
import { Empty } from '@/primitives/Empty'
import { Glass } from '@/primitives/Glass'
import { agentState } from '@/primitives/labels'
import { OUTPUT, TOUCH_SPRING } from '@/primitives/movement'
import { PressableView } from '@/primitives/Pressable'
import { RoundButton } from '@/primitives/RoundButton'
import { SIDE, SPACE, TOUCH } from '@/primitives/rhythm'
import { ListSkeleton } from '@/primitives/Skeleton'
import { TextBlock } from '@/primitives/TextBlock'
import { useColors } from '@/primitives/theme'
import { group } from './group'

const WITHOUT_MESSAGES: Message[] = []
const CORNER = 22

const hour = (t: number) => {
  const d = new Date(t)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function partSummary(m: Message) {
  const steps = m.partes.flatMap((p) => (p.tipo === 'steps' ? p.itens : []))
  const deliveries = m.partes.flatMap((p) => (p.tipo === 'delivery' ? [p.titulo] : []))
  return { passos: steps.length, entregas: deliveries }
}

export default function ConversationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const colors = useColors()
  const theme = useColorScheme() === 'light' ? 'claro' : 'escuro'
  const insets = useSafeAreaInsets()
  const conversation = useAppState((e) => e.conversas.find((c) => c.id === id))
  const agents = useAppState((e) => e.agentes)
  const eu = useAppState((e) => e.pessoa?.id ?? null)
  const messages = useAppState((e) => (id ? e.mensagens[id] : undefined) ?? WITHOUT_MESSAGES)
  const [text, setText] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [footerHeight, setFooterHeight] = useState(80)
  const seenOnOpen = useRef<Set<string> | null>(null)
  if (seenOnOpen.current === null && !loading) seenOnOpen.current = new Set(messages.map((m) => m.id))
  const agent = conversation?.agenteId ? agents.find((a) => a.id === conversation.agenteId) : undefined
  const title =
    agent?.nome ??
    (conversation ? (conversation.tipo === 'channel' ? `#${conversation.nome}` : conversation.nome) : '')
  const items = useMemo(() => group(messages).reverse(), [messages])
  const state = agent ? agentState(agent.estado) : null

  useOnOpenConversation(id, (id) => {
    openConversation(id)
    const { cliente, workspaceId } = readState()
    if (cliente && workspaceId) {
      void cliente
        .mensagens(workspaceId, id)
        .then((ms) =>
          change((e) => ({ ...e, mensagens: { ...e.mensagens, [id]: ms.filter((m) => !m.threadId) } })),
        )
        .catch(() => setError(t('chat.loadError')))
        .finally(() => setLoading(false))
      void cliente.lida(workspaceId, id).catch(() => {})
      change((e) => ({ ...e, conversas: e.conversas.map((c) => (c.id === id ? { ...c, naoLidas: 0 } : c)) }))
    }
    return () => openConversation(null)
  })

  const agentId = agent?.id
  const sleeping = useRef(false)
  sleeping.current = agent?.estado === 'sleeping'
  const typing = useTyping(
    () =>
      createTyping({
        reage: (r) => {
          if (!agentId) return
          if (sleeping.current) acorda(agentId)
          reage(agentId, r)
        },
        acorda: () => (agentId !== undefined && sleeping.current ? acorda(agentId) : false),
      }),
    [agentId],
  )
  const type = (t: string) => {
    setText(t)
    if (t.trim()) typing.tecla()
    else typing.para()
  }

  const envia = async () => {
    const body = text.trim()
    const { cliente, workspaceId } = readState()
    if (!body || !cliente || !workspaceId || !id) return
    setText('')
    setError('')
    typing.para()
    try {
      await sendWithGesture(
        body,
        async (x) => {
          const m = await cliente.envia(workspaceId, id, x)
          change((e) => {
            const list = e.mensagens[id] ?? []
            return list.some((y) => y.id === m.id)
              ? e
              : { ...e, mensagens: { ...e.mensagens, [id]: [...list, m] } }
          })
        },
        (r) => {
          if (agentId) reage(agentId, r, { daPessoa: true })
        },
        agent?.expressao,
      )
    } catch (e) {
      setText(body)
      setError(e instanceof Error ? e.message : t('chat.failed'))
    }
  }

  const hasText = !!text.trim()
  const envio = useSharedValue(0)
  useSpringUntil(envio, hasText ? 1 : 0, TOUCH_SPRING)
  const button = useAnimatedStyle(() => ({
    transform: [{ scale: 0.8 + envio.value * 0.2 }],
    opacity: withTiming(0.35 + envio.value * 0.65, { duration: 120 }),
  }))

  const profile = () => agent && router.push({ pathname: '/agente/[id]', params: { id: agent.id } })

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.fundo }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View pointerEvents="box-none" style={[styles.barra, { paddingTop: insets.top + SPACE.s }]}>
        <RoundButton icone="chevron-back" rotulo={t('common.back')} aoTocar={() => router.back()} />
        <PressableView
          accessibilityRole="button"
          accessibilityLabel={agent ? t('chat.profile', { name: agent.nome }) : title}
          onPress={profile}
          disabled={!agent}
          vibra
          escala={0.96}
          style={{ flexShrink: 1 }}
        >
          <Glass style={styles.pilula}>
            {agent ? (
              <AgentBroto agente={agent} tamanho={30} interativo />
            ) : (
              <TextBlock estilo="destaque" tom="textoSuave">
                #
              </TextBlock>
            )}
            <View style={{ flexShrink: 1 }}>
              <TextBlock estilo="subtitulo" peso="600" numberOfLines={1}>
                {agent?.nome ?? title.replace(/^#/, '')}
              </TextBlock>
              {state ? (
                <Animated.View key={`${agent?.estado}${agent?.atividade}`} entering={FadeIn.duration(200)}>
                  <TextBlock estilo="legenda" tom={state.papel} numberOfLines={1}>
                    {agent?.atividade && agent.estado !== 'idle' ? agent.atividade : state.texto}
                  </TextBlock>
                </Animated.View>
              ) : null}
            </View>
          </Glass>
        </PressableView>
        <View style={{ width: TOUCH }}>
          {agent ? (
            <RoundButton icone="ellipsis-horizontal" rotulo={t('chat.more')} aoTocar={profile} />
          ) : null}
        </View>
      </View>

      {loading && !messages.length ? (
        <View style={{ paddingTop: insets.top + 80 }}>
          <ListSkeleton linhas={4} />
        </View>
      ) : null}
      <Animated.FlatList
        inverted
        data={items}
        keyExtractor={(i) => i.chave}
        keyboardDismissMode="interactive"
        contentContainerStyle={{
          paddingHorizontal: SIDE,
          paddingTop: footerHeight + SPACE.s,
          paddingBottom: insets.top + TOUCH + SPACE.xl,
        }}
        ListFooterComponent={
          !loading && !messages.length ? (
            <Empty
              titulo={agent ? t('chat.sayHi', { name: agent.nome }) : t('chat.none')}
              texto={agent?.funcao}
            />
          ) : undefined
        }
        renderItem={({ item: i }) => {
          if (i.tipo === 'dia')
            return (
              <View style={styles.dia}>
                <TextBlock estilo="legenda" peso="600" tom="textoFraco">
                  {i.rotulo}
                </TextBlock>
              </View>
            )
          const m = i.m
          if (m.autorTipo === 'system')
            return (
              <TextBlock estilo="nota" tom="textoFraco" style={styles.sistema}>
                {m.texto}
              </TextBlock>
            )
          const fresh = seenOnOpen.current !== null && !seenOnOpen.current.has(m.id)
          const my = m.autorTipo === 'person' && m.autorId === eu
          const agentEntry = m.autorTipo === 'agent' ? agents.find((a) => a.id === m.autorId) : undefined
          const { passos, entregas } = partSummary(m)
          const nameColor = agentEntry
            ? (nameColors[theme][agentEntry.cor as keyof (typeof nameColors)['escuro']] ?? colors.textoSuave)
            : colors.textoSuave
          const input = fresh
            ? my
              ? FadeInDown.duration(240)
                  .easing(OUTPUT)
                  .withInitialValues({ opacity: 0, transform: [{ translateY: 12 }] })
              : FadeIn.duration(220).easing(OUTPUT)
            : undefined
          return (
            <Animated.View
              entering={input}
              style={[
                styles.linha,
                { marginTop: i.primeira ? SPACE.m : 2 },
                my && { justifyContent: 'flex-end' },
              ]}
            >
              <View style={[styles.coluna, my && { alignItems: 'flex-end' }]}>
                {!my && i.primeira && conversation?.tipo === 'channel' && agentEntry ? (
                  <View style={styles.quem}>
                    <AgentBroto agente={agentEntry} tamanho={20} />
                    <TextBlock estilo="nota" peso="600" style={{ color: nameColor }}>
                      {agentEntry.nome}
                    </TextBlock>
                  </View>
                ) : null}
                <View
                  style={[
                    styles.bolha,
                    {
                      backgroundColor: my ? colors.acento : colors.bolha,
                      borderTopLeftRadius: !my && !i.primeira ? 8 : CORNER,
                      borderBottomLeftRadius: !my && !i.ultima ? 8 : CORNER,
                      borderTopRightRadius: my && !i.primeira ? 8 : CORNER,
                      borderBottomRightRadius: my && !i.ultima ? 8 : CORNER,
                    },
                  ]}
                >
                  {m.texto ? (
                    <TextBlock
                      estilo="mensagem"
                      selectable
                      style={{ color: my ? colors.sobreAcento : colors.texto }}
                    >
                      {m.texto}
                    </TextBlock>
                  ) : null}
                  {passos || entregas.length ? (
                    <View style={[styles.partes, m.texto ? { marginTop: SPACE.s } : null]}>
                      {passos ? (
                        <View style={[styles.chip, { backgroundColor: colors.elevada }]}>
                          <Ionicons name="sparkles-outline" size={13} color={colors.textoSuave} />
                          <TextBlock estilo="legenda" tom="textoSuave">
                            {passos} {passos === 1 ? 'passo' : 'passos'}
                          </TextBlock>
                        </View>
                      ) : null}
                      {entregas.map((e) => (
                        <View key={e} style={[styles.chip, { backgroundColor: colors.elevada }]}>
                          <Ionicons name="document-text-outline" size={13} color={colors.textoSuave} />
                          <TextBlock estilo="legenda" tom="textoSuave" numberOfLines={1}>
                            {e}
                          </TextBlock>
                        </View>
                      ))}
                    </View>
                  ) : null}
                </View>
                {i.ultima ? (
                  <TextBlock estilo="legenda" tom="textoFraco" numerico style={styles.hora}>
                    {hour(m.criadoEm)}
                  </TextBlock>
                ) : null}
              </View>
            </Animated.View>
          )
        }}
      />

      <View
        style={[styles.pe, { paddingBottom: Math.max(insets.bottom, SPACE.s) }]}
        onLayout={(e) => setFooterHeight(e.nativeEvent.layout.height)}
      >
        {error ? (
          <Animated.View entering={FadeIn}>
            <TextBlock
              estilo="nota"
              tom="erro"
              style={{ paddingHorizontal: SPACE.s, paddingBottom: SPACE.xs }}
            >
              {error}
            </TextBlock>
          </Animated.View>
        ) : null}
        <Glass style={styles.cartao}>
          <TextInput
            value={text}
            onChangeText={type}
            placeholder={agent ? t('chat.messageTo', { name: agent.nome }) : t('chat.message')}
            placeholderTextColor={colors.textoFraco}
            multiline
            accessibilityLabel={t('chat.message')}
            style={[styles.entrada, { color: colors.texto }]}
          />
          <Animated.View style={button}>
            <PressableView
              accessibilityRole="button"
              accessibilityLabel={t('chat.send')}
              disabled={!hasText}
              onPress={() => void envia()}
              vibra
              escala={0.9}
              style={[styles.enviar, { backgroundColor: hasText ? colors.acento : colors.elevada }]}
            >
              {hasText ? (
                <Animated.View entering={ZoomIn.duration(160)} exiting={ZoomOut.duration(120)}>
                  <Ionicons name="arrow-up" size={20} color={colors.sobreAcento} />
                </Animated.View>
              ) : (
                <Ionicons name="arrow-up" size={20} color={colors.textoFraco} />
              )}
            </PressableView>
          </Animated.View>
        </Glass>
      </View>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  barra: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACE.m,
    paddingHorizontal: SIDE,
  },
  pilula: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.s,
    height: TOUCH + 4,
    borderRadius: (TOUCH + 4) / 2,
    paddingLeft: SPACE.s,
    paddingRight: SIDE,
    maxWidth: 260,
  },
  dia: { alignItems: 'center', marginTop: SPACE.l, marginBottom: SPACE.xs },
  sistema: { textAlign: 'center', paddingVertical: SPACE.xs, paddingHorizontal: SPACE.xl },
  linha: { flexDirection: 'row' },
  coluna: { maxWidth: '86%', flexShrink: 1, alignItems: 'flex-start' },
  quem: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4, marginLeft: 4 },
  bolha: { paddingHorizontal: 14, paddingVertical: 9, maxWidth: '100%', borderCurve: 'circular' },
  hora: { marginTop: 4, marginHorizontal: SPACE.s },
  partes: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: SPACE.s,
    paddingVertical: 3,
    borderRadius: 999,
  },
  pe: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: SPACE.s },
  cartao: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderRadius: 24,
    paddingLeft: SIDE,
    paddingRight: 6,
    paddingVertical: 6,
    minHeight: 52,
  },
  entrada: {
    flex: 1,
    maxHeight: 140,
    fontSize: 16,
    lineHeight: 22,
    paddingTop: 9,
    paddingBottom: 9,
    outlineWidth: 0,
  },
  enviar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
})
