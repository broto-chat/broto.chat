import { criarDigitacao, enviaComGesto } from '@broto/mascote/comportamento'
import type { Mensagem } from '@broto/tipos'
import { coresDeNome } from '@broto/tokens'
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
import { leEstado, muda, useEstado } from '@/cliente/estado'
import { abreConversa } from '@/cliente/sessao'
import { t } from '@/comum/i18n'
import { useMolaAte } from '@/ganchos/animacao'
import { useAoAbrirConversa, useDigitacao } from '@/ganchos/conversa'
import { BotaoRedondo } from '@/primitivas/BotaoRedondo'
import { acorda, BrotoDoAgente, reage } from '@/primitivas/Broto'
import { EsqueletoDeLista } from '@/primitivas/Esqueleto'
import { MOLA_TOQUE, SAIDA } from '@/primitivas/movimento'
import { Pressionavel } from '@/primitivas/Pressionavel'
import { ESPACO, LADO, TOQUE } from '@/primitivas/ritmo'
import { estadoDoAgente } from '@/primitivas/rotulos'
import { Texto } from '@/primitivas/Texto'
import { useCores } from '@/primitivas/tema'
import { Vazio } from '@/primitivas/Vazio'
import { Vidro } from '@/primitivas/Vidro'
import { agrupa } from './agrupa'

const SEM_MENSAGENS: Mensagem[] = []
const CANTO = 22

const hora = (t: number) => {
  const d = new Date(t)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function resumoDasPartes(m: Mensagem) {
  const passos = m.partes.flatMap((p) => (p.tipo === 'passos' ? p.itens : []))
  const entregas = m.partes.flatMap((p) => (p.tipo === 'entrega' ? [p.titulo] : []))
  return { passos: passos.length, entregas }
}

export default function ConversaTela() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const cores = useCores()
  const tema = useColorScheme() === 'light' ? 'claro' : 'escuro'
  const insets = useSafeAreaInsets()
  const conversa = useEstado((e) => e.conversas.find((c) => c.id === id))
  const agentes = useEstado((e) => e.agentes)
  const eu = useEstado((e) => e.pessoa?.id ?? null)
  const mensagens = useEstado((e) => (id ? e.mensagens[id] : undefined) ?? SEM_MENSAGENS)
  const [texto, setTexto] = useState('')
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [alturaDoPe, setAlturaDoPe] = useState(80)
  const vistasAoAbrir = useRef<Set<string> | null>(null)
  if (vistasAoAbrir.current === null && !carregando)
    vistasAoAbrir.current = new Set(mensagens.map((m) => m.id))
  const agente = conversa?.agenteId ? agentes.find((a) => a.id === conversa.agenteId) : undefined
  const titulo =
    agente?.nome ?? (conversa ? (conversa.tipo === 'channel' ? `#${conversa.nome}` : conversa.nome) : '')
  const itens = useMemo(() => agrupa(mensagens).reverse(), [mensagens])
  const estado = agente ? estadoDoAgente(agente.estado) : null

  useAoAbrirConversa(id, (id) => {
    abreConversa(id)
    const { cliente, workspaceId } = leEstado()
    if (cliente && workspaceId) {
      void cliente
        .mensagens(workspaceId, id)
        .then((ms) =>
          muda((e) => ({ ...e, mensagens: { ...e.mensagens, [id]: ms.filter((m) => !m.threadId) } })),
        )
        .catch(() => setErro(t('chat.loadError')))
        .finally(() => setCarregando(false))
      void cliente.lida(workspaceId, id).catch(() => {})
      muda((e) => ({ ...e, conversas: e.conversas.map((c) => (c.id === id ? { ...c, naoLidas: 0 } : c)) }))
    }
    return () => abreConversa(null)
  })

  const agenteId = agente?.id
  const dormindo = useRef(false)
  dormindo.current = agente?.estado === 'sleeping'
  const digitacao = useDigitacao(
    () =>
      criarDigitacao({
        reage: (r) => {
          if (!agenteId) return
          if (dormindo.current) acorda(agenteId)
          reage(agenteId, r)
        },
        acorda: () => (agenteId !== undefined && dormindo.current ? acorda(agenteId) : false),
      }),
    [agenteId],
  )
  const digita = (t: string) => {
    setTexto(t)
    if (t.trim()) digitacao.tecla()
    else digitacao.para()
  }

  const envia = async () => {
    const corpo = texto.trim()
    const { cliente, workspaceId } = leEstado()
    if (!corpo || !cliente || !workspaceId || !id) return
    setTexto('')
    setErro('')
    digitacao.para()
    try {
      await enviaComGesto(
        corpo,
        async (x) => {
          const m = await cliente.envia(workspaceId, id, x)
          muda((e) => {
            const lista = e.mensagens[id] ?? []
            return lista.some((y) => y.id === m.id)
              ? e
              : { ...e, mensagens: { ...e.mensagens, [id]: [...lista, m] } }
          })
        },
        (r) => {
          if (agenteId) reage(agenteId, r, { daPessoa: true })
        },
        agente?.expressao,
      )
    } catch (e) {
      setTexto(corpo)
      setErro(e instanceof Error ? e.message : t('chat.failed'))
    }
  }

  const temTexto = !!texto.trim()
  const envio = useSharedValue(0)
  useMolaAte(envio, temTexto ? 1 : 0, MOLA_TOQUE)
  const botao = useAnimatedStyle(() => ({
    transform: [{ scale: 0.8 + envio.value * 0.2 }],
    opacity: withTiming(0.35 + envio.value * 0.65, { duration: 120 }),
  }))

  const perfil = () => agente && router.push({ pathname: '/agente/[id]', params: { id: agente.id } })

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: cores.fundo }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View pointerEvents="box-none" style={[estilos.barra, { paddingTop: insets.top + ESPACO.s }]}>
        <BotaoRedondo icone="chevron-back" rotulo={t('common.back')} aoTocar={() => router.back()} />
        <Pressionavel
          accessibilityRole="button"
          accessibilityLabel={agente ? t('chat.profile', { name: agente.nome }) : titulo}
          onPress={perfil}
          disabled={!agente}
          vibra
          escala={0.96}
          style={{ flexShrink: 1 }}
        >
          <Vidro style={estilos.pilula}>
            {agente ? (
              <BrotoDoAgente agente={agente} tamanho={30} interativo />
            ) : (
              <Texto estilo="destaque" tom="textoSuave">
                #
              </Texto>
            )}
            <View style={{ flexShrink: 1 }}>
              <Texto estilo="subtitulo" peso="600" numberOfLines={1}>
                {agente?.nome ?? titulo.replace(/^#/, '')}
              </Texto>
              {estado ? (
                <Animated.View key={`${agente?.estado}${agente?.atividade}`} entering={FadeIn.duration(200)}>
                  <Texto estilo="legenda" tom={estado.papel} numberOfLines={1}>
                    {agente?.atividade && agente.estado !== 'idle' ? agente.atividade : estado.texto}
                  </Texto>
                </Animated.View>
              ) : null}
            </View>
          </Vidro>
        </Pressionavel>
        <View style={{ width: TOQUE }}>
          {agente ? (
            <BotaoRedondo icone="ellipsis-horizontal" rotulo={t('chat.more')} aoTocar={perfil} />
          ) : null}
        </View>
      </View>

      {carregando && !mensagens.length ? (
        <View style={{ paddingTop: insets.top + 80 }}>
          <EsqueletoDeLista linhas={4} />
        </View>
      ) : null}
      <Animated.FlatList
        inverted
        data={itens}
        keyExtractor={(i) => i.chave}
        keyboardDismissMode="interactive"
        contentContainerStyle={{
          paddingHorizontal: LADO,
          paddingTop: alturaDoPe + ESPACO.s,
          paddingBottom: insets.top + TOQUE + ESPACO.xl,
        }}
        ListFooterComponent={
          !carregando && !mensagens.length ? (
            <Vazio
              titulo={agente ? t('chat.sayHi', { name: agente.nome }) : t('chat.none')}
              texto={agente?.funcao}
            />
          ) : undefined
        }
        renderItem={({ item: i }) => {
          if (i.tipo === 'dia')
            return (
              <View style={estilos.dia}>
                <Texto estilo="legenda" peso="600" tom="textoFraco">
                  {i.rotulo}
                </Texto>
              </View>
            )
          const m = i.m
          if (m.autorTipo === 'system')
            return (
              <Texto estilo="nota" tom="textoFraco" style={estilos.sistema}>
                {m.texto}
              </Texto>
            )
          const nova = vistasAoAbrir.current !== null && !vistasAoAbrir.current.has(m.id)
          const minha = m.autorTipo === 'person' && m.autorId === eu
          const ag = m.autorTipo === 'agent' ? agentes.find((a) => a.id === m.autorId) : undefined
          const { passos, entregas } = resumoDasPartes(m)
          const corDoNome = ag
            ? (coresDeNome[tema][ag.cor as keyof (typeof coresDeNome)['escuro']] ?? cores.textoSuave)
            : cores.textoSuave
          const entrada = nova
            ? minha
              ? FadeInDown.duration(240)
                  .easing(SAIDA)
                  .withInitialValues({ opacity: 0, transform: [{ translateY: 12 }] })
              : FadeIn.duration(220).easing(SAIDA)
            : undefined
          return (
            <Animated.View
              entering={entrada}
              style={[
                estilos.linha,
                { marginTop: i.primeira ? ESPACO.m : 2 },
                minha && { justifyContent: 'flex-end' },
              ]}
            >
              <View style={[estilos.coluna, minha && { alignItems: 'flex-end' }]}>
                {!minha && i.primeira && conversa?.tipo === 'channel' && ag ? (
                  <View style={estilos.quem}>
                    <BrotoDoAgente agente={ag} tamanho={20} />
                    <Texto estilo="nota" peso="600" style={{ color: corDoNome }}>
                      {ag.nome}
                    </Texto>
                  </View>
                ) : null}
                <View
                  style={[
                    estilos.bolha,
                    {
                      backgroundColor: minha ? cores.acento : cores.bolha,
                      borderTopLeftRadius: !minha && !i.primeira ? 8 : CANTO,
                      borderBottomLeftRadius: !minha && !i.ultima ? 8 : CANTO,
                      borderTopRightRadius: minha && !i.primeira ? 8 : CANTO,
                      borderBottomRightRadius: minha && !i.ultima ? 8 : CANTO,
                    },
                  ]}
                >
                  {m.texto ? (
                    <Texto
                      estilo="mensagem"
                      selectable
                      style={{ color: minha ? cores.sobreAcento : cores.texto }}
                    >
                      {m.texto}
                    </Texto>
                  ) : null}
                  {passos || entregas.length ? (
                    <View style={[estilos.partes, m.texto ? { marginTop: ESPACO.s } : null]}>
                      {passos ? (
                        <View style={[estilos.chip, { backgroundColor: cores.elevada }]}>
                          <Ionicons name="sparkles-outline" size={13} color={cores.textoSuave} />
                          <Texto estilo="legenda" tom="textoSuave">
                            {passos} {passos === 1 ? 'passo' : 'passos'}
                          </Texto>
                        </View>
                      ) : null}
                      {entregas.map((e) => (
                        <View key={e} style={[estilos.chip, { backgroundColor: cores.elevada }]}>
                          <Ionicons name="document-text-outline" size={13} color={cores.textoSuave} />
                          <Texto estilo="legenda" tom="textoSuave" numberOfLines={1}>
                            {e}
                          </Texto>
                        </View>
                      ))}
                    </View>
                  ) : null}
                </View>
                {i.ultima ? (
                  <Texto estilo="legenda" tom="textoFraco" numerico style={estilos.hora}>
                    {hora(m.criadoEm)}
                  </Texto>
                ) : null}
              </View>
            </Animated.View>
          )
        }}
      />

      <View
        style={[estilos.pe, { paddingBottom: Math.max(insets.bottom, ESPACO.s) }]}
        onLayout={(e) => setAlturaDoPe(e.nativeEvent.layout.height)}
      >
        {erro ? (
          <Animated.View entering={FadeIn}>
            <Texto estilo="nota" tom="erro" style={{ paddingHorizontal: ESPACO.s, paddingBottom: ESPACO.xs }}>
              {erro}
            </Texto>
          </Animated.View>
        ) : null}
        <Vidro style={estilos.cartao}>
          <TextInput
            value={texto}
            onChangeText={digita}
            placeholder={agente ? t('chat.messageTo', { name: agente.nome }) : t('chat.message')}
            placeholderTextColor={cores.textoFraco}
            multiline
            accessibilityLabel={t('chat.message')}
            style={[estilos.entrada, { color: cores.texto }]}
          />
          <Animated.View style={botao}>
            <Pressionavel
              accessibilityRole="button"
              accessibilityLabel={t('chat.send')}
              disabled={!temTexto}
              onPress={() => void envia()}
              vibra
              escala={0.9}
              style={[estilos.enviar, { backgroundColor: temTexto ? cores.acento : cores.elevada }]}
            >
              {temTexto ? (
                <Animated.View entering={ZoomIn.duration(160)} exiting={ZoomOut.duration(120)}>
                  <Ionicons name="arrow-up" size={20} color={cores.sobreAcento} />
                </Animated.View>
              ) : (
                <Ionicons name="arrow-up" size={20} color={cores.textoFraco} />
              )}
            </Pressionavel>
          </Animated.View>
        </Vidro>
      </View>
    </KeyboardAvoidingView>
  )
}

const estilos = StyleSheet.create({
  barra: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: ESPACO.m,
    paddingHorizontal: LADO,
  },
  pilula: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ESPACO.s,
    height: TOQUE + 4,
    borderRadius: (TOQUE + 4) / 2,
    paddingLeft: ESPACO.s,
    paddingRight: LADO,
    maxWidth: 260,
  },
  dia: { alignItems: 'center', marginTop: ESPACO.l, marginBottom: ESPACO.xs },
  sistema: { textAlign: 'center', paddingVertical: ESPACO.xs, paddingHorizontal: ESPACO.xl },
  linha: { flexDirection: 'row' },
  coluna: { maxWidth: '86%', flexShrink: 1, alignItems: 'flex-start' },
  quem: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4, marginLeft: 4 },
  bolha: { paddingHorizontal: 14, paddingVertical: 9, maxWidth: '100%', borderCurve: 'circular' },
  hora: { marginTop: 4, marginHorizontal: ESPACO.s },
  partes: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: ESPACO.s,
    paddingVertical: 3,
    borderRadius: 999,
  },
  pe: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: ESPACO.s },
  cartao: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderRadius: 24,
    paddingLeft: LADO,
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
