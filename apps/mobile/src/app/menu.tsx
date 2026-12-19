import { escuro } from '@broto/tokens'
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
import { useEstado } from '@/cliente/estado'
import { useTransicaoAte } from '@/ganchos/animacao'
import { Broto } from '@/primitivas/Broto'
import { SAIDA, TEMPO } from '@/primitivas/movimento'
import { Pressionavel } from '@/primitivas/Pressionavel'
import { ESPACO, LADO } from '@/primitivas/ritmo'
import { Texto } from '@/primitivas/Texto'
import { useCores } from '@/primitivas/tema'

type Icone = ComponentProps<typeof Ionicons>['name']

export default function Menu() {
  const cores = useCores()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const largura = Math.min(340, width * 0.84)
  const menos = useReducedMotion()
  const aberta = useSharedValue(0)
  const time = useEstado((e) => e.nomeDoTime)
  const pessoa = useEstado((e) => e.pessoa)
  const pedidos = useEstado((e) => e.aprovacoes.filter((a) => a.estado === 'pendente' && !a.reservada).length)
  const revisar = useEstado((e) => e.tarefas.filter((t) => t.estado === 'revisao' && !t.arquivada).length)
  const naoLidas = useEstado((e) => e.conversas.reduce((s, c) => s + (c.naoLidas ? 1 : 0), 0))
  const trabalhando = useEstado(
    (e) => e.agentes.filter((a) => a.estado === 'trabalhando' || a.estado === 'pensando').length,
  )

  useTransicaoAte(aberta, 1, { duration: menos ? 0 : TEMPO.folha, easing: SAIDA })

  const fecha = (depois?: () => void) => {
    aberta.value = withTiming(0, { duration: menos ? 0 : TEMPO.rapido, easing: SAIDA }, (ok) => {
      if (ok) runOnJS(sai)(depois)
    })
  }
  const sai = (depois?: () => void) => {
    router.back()
    depois?.()
  }
  const painel = useAnimatedStyle(() => ({ transform: [{ translateX: (aberta.value - 1) * largura }] }))
  const veu = useAnimatedStyle(() => ({ opacity: aberta.value * 0.55 }))

  const item = (icone: Icone, rotulo: string, aoTocar: () => void, conta?: number, ambar?: boolean) => (
    <Pressionavel
      accessibilityRole="button"
      accessibilityLabel={conta ? `${rotulo}, ${conta}` : rotulo}
      onPress={aoTocar}
      vibra
      style={estilos.item}
    >
      <Ionicons name={icone} size={22} color={cores.texto} />
      <Texto estilo="chamada" peso="500" style={{ flex: 1 }}>
        {rotulo}
      </Texto>
      {conta ? (
        <View style={[estilos.conta, { backgroundColor: ambar ? escuro.atencao : cores.elevada }]}>
          <Texto estilo="legenda" peso="700" numerico style={{ color: ambar ? escuro.fundo : cores.texto }}>
            {conta}
          </Texto>
        </View>
      ) : null}
    </Pressionavel>
  )
  const vai = (rota: '/caixa' | '/agentes' | '/tarefas' | '/ajustes') => fecha(() => router.push(rota))

  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: escuro.moldura }, veu]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Fechar o menu"
          style={{ flex: 1 }}
          onPress={() => fecha()}
        />
      </Animated.View>
      <Animated.View
        style={[
          estilos.painel,
          {
            width: largura,
            backgroundColor: cores.moldura,
            paddingTop: insets.top + ESPACO.l,
            paddingBottom: insets.bottom + ESPACO.l,
          },
          painel,
        ]}
      >
        <View style={estilos.topo}>
          <Broto tamanho={44} interativo />
          <View style={{ flex: 1 }}>
            <Texto estilo="titulo2" numberOfLines={1} style={{ letterSpacing: -0.4 }}>
              {time || 'broto'}
            </Texto>
            <Texto estilo="nota" tom="textoFraco">
              {trabalhando
                ? `${trabalhando} ${trabalhando === 1 ? 'agente trabalhando' : 'agentes trabalhando'}`
                : 'Tudo calmo'}
            </Texto>
          </View>
        </View>
        <View style={estilos.lista}>
          {item('chatbubbles-outline', 'Conversas', () => fecha(), naoLidas)}
          {item('file-tray-outline', 'Caixa', () => vai('/caixa'), pedidos, true)}
          {item('people-outline', 'Agentes', () => vai('/agentes'))}
          {item('checkbox-outline', 'Tarefas', () => vai('/tarefas'), revisar, true)}
        </View>
        <View style={{ flex: 1 }} />
        <Pressionavel
          accessibilityRole="button"
          accessibilityLabel="Ajustes"
          onPress={() => vai('/ajustes')}
          style={estilos.eu}
        >
          <View style={[estilos.foto, { backgroundColor: cores.acento }]}>
            <Texto estilo="nota" peso="700" style={{ color: cores.sobreAcento }}>
              {(pessoa?.nome ?? '?').slice(0, 1).toUpperCase()}
            </Texto>
          </View>
          <View style={{ flex: 1 }}>
            <Texto estilo="subtitulo" peso="600" numberOfLines={1}>
              {pessoa?.nome}
            </Texto>
            <Texto estilo="nota" tom="textoFraco" numberOfLines={1}>
              Ajustes
            </Texto>
          </View>
          <Ionicons name="settings-outline" size={20} color={cores.textoFraco} />
        </Pressionavel>
      </Animated.View>
    </View>
  )
}

const estilos = StyleSheet.create({
  painel: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderTopRightRadius: 28,
    borderBottomRightRadius: 28,
    borderCurve: 'continuous',
    paddingHorizontal: ESPACO.s,
  },
  topo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ESPACO.m,
    paddingHorizontal: LADO - 4,
    paddingBottom: ESPACO.xl,
  },
  lista: { gap: 2 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ESPACO.l,
    paddingHorizontal: LADO - 4,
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
    gap: ESPACO.m,
    paddingHorizontal: LADO - 4,
    minHeight: 56,
  },
  foto: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
})
