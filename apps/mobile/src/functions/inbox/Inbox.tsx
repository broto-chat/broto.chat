import { type Approval, HOLD_MIN_MS, type InboxItem } from '@broto/types'
import Ionicons from '@expo/vector-icons/Ionicons'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { Pressable, RefreshControl, SectionList, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { change, readState, useAppState } from '@/client/state'
import { t } from '@/common/i18n'
import { useLoad } from '@/hooks/load'
import { AgentBroto } from '@/primitives/Broto'
import { Button } from '@/primitives/Button'
import { Empty } from '@/primitives/Empty'
import { HoldButton } from '@/primitives/HoldButton'
import { LargeTitle, TitleBar, useTitleScroll } from '@/primitives/LargeTitle'
import { RoundButton } from '@/primitives/RoundButton'
import { CORNER, SIDE, SPACE } from '@/primitives/rhythm'
import { ListSkeleton } from '@/primitives/Skeleton'
import { TextBlock } from '@/primitives/TextBlock'
import { useColors } from '@/primitives/theme'
import { when } from '@/primitives/when'
import { canDecideHere, type Destination, destination } from './destination'

const ICON: Partial<Record<InboxItem['tipo'], React.ComponentProps<typeof Ionicons>['name']>> = {
  falha: 'alert-circle-outline',
  entrega: 'document-text-outline',
  revisao: 'checkmark-done-outline',
  mencao: 'at',
  pergunta: 'help-circle-outline',
  enquete: 'stats-chart-outline',
  thread: 'chatbubble-ellipses-outline',
  wiki: 'book-outline',
  servidor: 'server-outline',
}

export default function Inbox() {
  const colors = useColors()
  const { y, aoRolarJs } = useTitleScroll()
  const insets = useSafeAreaInsets()
  const time = useAppState((e) => e.nomeDoTime)
  const agents = useAppState((e) => e.agentes)
  const approvals = useAppState((e) => e.aprovacoes)
  const [items, setItems] = useState<InboxItem[] | null>(null)
  const [relendo, setRelendo] = useState(false)
  const [error, setError] = useState('')
  const [decidindo, setDecidindo] = useState<string | null>(null)

  const read = useCallback(async () => {
    const { cliente, workspaceId } = readState()
    if (!cliente || !workspaceId) return
    try {
      const c = await cliente.caixa(workspaceId)
      setItems(c.itens)
      setError('')
    } catch {
      setError(t('inbox.loadError'))
    }
  }, [])

  useFocusEffect(
    useCallback(() => {
      void read()
    }, [read]),
  )
  const requestsAndStates = approvals.map((a) => `${a.id}:${a.estado}`).join()
  useLoad(() => read(), [requestsAndStates])

  const decide = async (approval: Approval, decision: 'approved' | 'declined', heldMs?: number) => {
    const { cliente, workspaceId } = readState()
    if (!cliente || !workspaceId) return
    setDecidindo(approval.id)
    try {
      const fresh = await cliente.decide(
        workspaceId,
        approval.id,
        decision,
        heldMs !== undefined ? { metodo: 'hold', segurouMs: heldMs } : { metodo: 'tap' },
        approval.versao,
      )
      change((e) => ({ ...e, aprovacoes: e.aprovacoes.map((x) => (x.id === fresh.id ? fresh : x)) }))
      await read()
    } catch (e) {
      setError(e instanceof Error ? e.message : t('chat.failed'))
    } finally {
      setDecidindo(null)
    }
  }

  const doOpen = (to: Destination) => {
    if (to.kind === 'conversation') router.push({ pathname: '/conversation/[id]', params: { id: to.id } })
    else if (to.kind === 'task') router.push({ pathname: '/task/[id]', params: { id: to.id } })
  }

  const pending = (items ?? []).filter((i) => i.pendente)
  const rest = (items ?? []).filter((i) => !i.pendente)
  const sections = [
    ...(pending.length ? [{ chave: 'espera', titulo: t('inbox.waiting'), data: pending }] : []),
    ...(rest.length ? [{ chave: 'novidades', titulo: t('inbox.news'), data: rest }] : []),
  ]

  return (
    <View style={{ flex: 1, backgroundColor: colors.fundo }}>
      <TitleBar
        titulo={t('inbox.title')}
        y={y}
        esquerda={
          <RoundButton icone="chevron-back" rotulo={t('common.back')} aoTocar={() => router.back()} />
        }
      />
      <SectionList
        onScroll={aoRolarJs}
        scrollEventThrottle={16}
        sections={sections}
        keyExtractor={(i) => i.chave}
        contentContainerStyle={{
          paddingHorizontal: SIDE,
          paddingBottom: insets.bottom + SPACE.xl,
          gap: SPACE.s,
        }}
        stickySectionHeadersEnabled={false}
        refreshControl={
          <RefreshControl
            refreshing={relendo}
            tintColor={colors.textoSuave}
            onRefresh={() => {
              setRelendo(true)
              void read().finally(() => setRelendo(false))
            }}
          />
        }
        ListHeaderComponent={
          <>
            <View style={{ marginHorizontal: -SIDE }}>
              <LargeTitle titulo={t('inbox.title')} legenda={time} y={y} />
            </View>
            {error ? (
              <TextBlock estilo="nota" tom="erro" style={{ paddingVertical: SPACE.s }}>
                {error}
              </TextBlock>
            ) : null}
          </>
        }
        ListEmptyComponent={
          items === null ? (
            <ListSkeleton linhas={4} />
          ) : (
            <Empty titulo={t('inbox.emptyTitle')} texto={t('inbox.emptyHint')} />
          )
        }
        renderSectionHeader={({ section }) => (
          <View style={styles.secao}>
            {section.chave === 'espera' ? (
              <View style={[styles.ponto, { backgroundColor: colors.atencao }]} />
            ) : null}
            <TextBlock estilo="destaque">
              {section.titulo} · {section.data.length}
            </TextBlock>
          </View>
        )}
        renderItem={({ item: i }) => {
          const agent = agents.find((a) => a.id === i.agenteId)
          const target = i.alvo
          const approval =
            target.tela === 'aprovar' ? approvals.find((a) => a.id === target.aprovacaoId) : undefined
          const decideHere = canDecideHere(approval)
          const to = destination(i, approvals)
          const opens = to.kind === 'conversation' || to.kind === 'task'
          const icon = ICON[i.tipo]
          return (
            <Pressable
              accessible={opens}
              accessibilityRole={opens ? 'button' : undefined}
              accessibilityLabel={opens ? i.titulo : undefined}
              onPress={opens ? () => doOpen(to) : undefined}
              style={({ pressed }) => [
                styles.cartao,
                {
                  backgroundColor: colors.superficie,
                  borderColor: i.pendente ? colors.atencao : 'transparent',
                  opacity: opens && pressed ? 0.85 : 1,
                },
              ]}
            >
              <View style={styles.topo}>
                {agent ? (
                  <AgentBroto agente={agent} tamanho={34} />
                ) : icon ? (
                  <View style={[styles.icone, { backgroundColor: colors.elevada }]}>
                    <Ionicons name={icon} size={18} color={colors.textoSuave} />
                  </View>
                ) : null}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <TextBlock estilo="destaque" numberOfLines={2}>
                    {i.titulo}
                  </TextBlock>
                  <TextBlock estilo="nota" tom="textoFraco" numberOfLines={1}>
                    {[i.onde ?? i.autor, when(i.em)].filter(Boolean).join(' · ')}
                  </TextBlock>
                </View>
              </View>
              {i.texto ? (
                <TextBlock estilo="subtitulo" tom="textoSuave" numberOfLines={4}>
                  {i.texto}
                </TextBlock>
              ) : null}
              {approval?.motivo && decideHere ? (
                <TextBlock estilo="legenda" tom="textoFraco">
                  {approval.motivo}
                </TextBlock>
              ) : null}
              {to.kind === 'computer' ? (
                <TextBlock estilo="legenda" tom="textoFraco">
                  {t(to.hint)}
                </TextBlock>
              ) : null}
              {decideHere ? (
                <View style={styles.acoes}>
                  <Button
                    flex
                    tipo="tonal"
                    rotulo={t('inbox.reject')}
                    desligado={decidindo === approval.id}
                    aoTocar={() => void decide(approval, 'declined')}
                  />
                  {approval.irreversivel ? (
                    <HoldButton
                      rotulo={t('inbox.holdApprove')}
                      ms={HOLD_MIN_MS}
                      desligado={decidindo === approval.id}
                      aoCompletar={(ms) => void decide(approval, 'approved', ms)}
                    />
                  ) : (
                    <Button
                      flex
                      rotulo={t('inbox.approve')}
                      ocupado={decidindo === approval.id}
                      aoTocar={() => void decide(approval, 'approved')}
                    />
                  )}
                </View>
              ) : null}
            </Pressable>
          )
        }}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  cartao: { padding: SIDE, gap: SPACE.s, borderRadius: CORNER, borderCurve: 'continuous', borderWidth: 1 },
  topo: { flexDirection: 'row', alignItems: 'center', gap: SPACE.m },
  icone: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  acoes: { flexDirection: 'row', gap: SPACE.s, marginTop: SPACE.xs },
  secao: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: SPACE.l, marginBottom: SPACE.xs },
  ponto: { width: 8, height: 8, borderRadius: 4 },
})
