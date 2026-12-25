import { dark } from '@broto/tokens'
import Ionicons from '@expo/vector-icons/Ionicons'
import { router } from 'expo-router'
import type { ComponentProps } from 'react'
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useAppState } from '@/client/state'
import { t, tp } from '@/common/i18n'
import { useTransitionUntil } from '@/hooks/animation'
import { Broto } from '@/primitives/Broto'
import { OUTPUT, TIME } from '@/primitives/movement'
import { PressableView } from '@/primitives/Pressable'
import { SIDE, SPACE } from '@/primitives/rhythm'
import { TextBlock } from '@/primitives/TextBlock'
import { useColors } from '@/primitives/theme'

type Icon = ComponentProps<typeof Ionicons>['name']

export default function Menu() {
  const colors = useColors()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const largura = Math.min(340, width * 0.84)
  const less = useReducedMotion()
  const openItem = useSharedValue(0)
  const time = useAppState((e) => e.nomeDoTime)
  const person = useAppState((e) => e.pessoa)
  const requests = useAppState(
    (e) => e.aprovacoes.filter((a) => a.estado === 'pending' && !a.reservada).length,
  )
  const review = useAppState((e) => e.tarefas.filter((t) => t.estado === 'review' && !t.arquivada).length)
  const unread = useAppState((e) => e.conversas.reduce((s, c) => s + (c.naoLidas ? 1 : 0), 0))
  const working = useAppState(
    (e) => e.agentes.filter((a) => a.estado === 'working' || a.estado === 'thinking').length,
  )

  useTransitionUntil(openItem, 1, { duration: less ? 0 : TIME.folha, easing: OUTPUT })

  const fecha = (after?: () => void) => {
    openItem.value = withTiming(0, { duration: less ? 0 : TIME.rapido, easing: OUTPUT }, (ok) => {
      if (ok) runOnJS(exit)(after)
    })
  }
  const exit = (after?: () => void) => {
    router.back()
    after?.()
  }
  const panel = useAnimatedStyle(() => ({ transform: [{ translateX: (openItem.value - 1) * largura }] }))
  const veu = useAnimatedStyle(() => ({ opacity: openItem.value * 0.55 }))

  const item = (icon: Icon, label: string, onTouch: () => void, account?: number, ambar?: boolean) => (
    <PressableView
      accessibilityRole="button"
      accessibilityLabel={account ? `${label}, ${account}` : label}
      onPress={onTouch}
      vibra
      style={styles.item}
    >
      <Ionicons name={icon} size={22} color={colors.texto} />
      <TextBlock estilo="chamada" peso="500" style={{ flex: 1 }}>
        {label}
      </TextBlock>
      {account ? (
        <View style={[styles.conta, { backgroundColor: ambar ? dark.atencao : colors.elevada }]}>
          <TextBlock
            estilo="legenda"
            peso="700"
            numerico
            style={{ color: ambar ? dark.fundo : colors.texto }}
          >
            {account}
          </TextBlock>
        </View>
      ) : null}
    </PressableView>
  )
  const go = (route: '/caixa' | '/agentes' | '/tarefas' | '/ajustes') => fecha(() => router.push(route))

  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: dark.moldura }, veu]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('menu.close')}
          style={{ flex: 1 }}
          onPress={() => fecha()}
        />
      </Animated.View>
      <Animated.View
        style={[
          styles.painel,
          {
            width: largura,
            backgroundColor: colors.moldura,
            paddingTop: insets.top + SPACE.l,
            paddingBottom: insets.bottom + SPACE.l,
          },
          panel,
        ]}
      >
        <View style={styles.topo}>
          <Broto tamanho={44} interativo />
          <View style={{ flex: 1 }}>
            <TextBlock estilo="titulo2" numberOfLines={1} style={{ letterSpacing: -0.4 }}>
              {time || 'broto'}
            </TextBlock>
            <TextBlock estilo="nota" tom="textoFraco">
              {working ? tp('menu.working', working) : t('menu.calm')}
            </TextBlock>
          </View>
        </View>
        <View style={styles.lista}>
          {item('chatbubbles-outline', t('menu.conversations'), () => fecha(), unread)}
          {item('file-tray-outline', t('menu.inbox'), () => go('/caixa'), requests, true)}
          {item('people-outline', t('menu.agents'), () => go('/agentes'))}
          {item('checkbox-outline', t('menu.tasks'), () => go('/tarefas'), review, true)}
        </View>
        <View style={{ flex: 1 }} />
        <PressableView
          accessibilityRole="button"
          accessibilityLabel={t('menu.settings')}
          onPress={() => go('/ajustes')}
          style={styles.eu}
        >
          <View style={[styles.foto, { backgroundColor: colors.acento }]}>
            <TextBlock estilo="nota" peso="700" style={{ color: colors.sobreAcento }}>
              {(person?.nome ?? '?').slice(0, 1).toUpperCase()}
            </TextBlock>
          </View>
          <View style={{ flex: 1 }}>
            <TextBlock estilo="subtitulo" peso="600" numberOfLines={1}>
              {person?.nome}
            </TextBlock>
            <TextBlock estilo="nota" tom="textoFraco" numberOfLines={1}>
              Ajustes
            </TextBlock>
          </View>
          <Ionicons name="settings-outline" size={20} color={colors.textoFraco} />
        </PressableView>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  painel: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderTopRightRadius: 28,
    borderBottomRightRadius: 28,
    borderCurve: 'continuous',
    paddingHorizontal: SPACE.s,
  },
  topo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.m,
    paddingHorizontal: SIDE - 4,
    paddingBottom: SPACE.xl,
  },
  lista: { gap: 2 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.l,
    paddingHorizontal: SIDE - 4,
    minHeight: 50,
    borderRadius: 14,
  },
  conta: {
    minWidth: 24,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eu: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.m,
    paddingHorizontal: SIDE - 4,
    minHeight: 56,
  },
  foto: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
})
