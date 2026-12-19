import type { Agente, Conversa } from '@broto/tipos'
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
import { emOrdem, useEstado } from '@/cliente/estado'
import { relePainel } from '@/cliente/sessao'
import { BotaoRedondo } from '@/primitivas/BotaoRedondo'
import { EsqueletoDeLista } from '@/primitivas/Esqueleto'
import { LinhaDeConversa } from '@/primitivas/LinhaDeConversa'
import { Pressionavel } from '@/primitivas/Pressionavel'
import { quando } from '@/primitivas/quando'
import { RostoComSelo } from '@/primitivas/RostoComSelo'
import { ESPACO, LADO } from '@/primitivas/ritmo'
import { ESTADO_DO_AGENTE } from '@/primitivas/rotulos'
import { Texto } from '@/primitivas/Texto'
import { BarraDoTitulo, TituloGrande, useRolagemDoTitulo } from '@/primitivas/TituloGrande'
import { useCores } from '@/primitivas/tema'
import { Vazio } from '@/primitivas/Vazio'
import { Vidro } from '@/primitivas/Vidro'

const ATIVOS = new Set(['esperando', 'trabalhando', 'pensando'])
const sem = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export default function Inicio() {
  const cores = useCores()
  const insets = useSafeAreaInsets()
  const entrou = useEstado((e) => !!e.cliente)
  const conversas = useEstado((e) => e.conversas)
  const agentes = useEstado((e) => e.agentes)
  const time = useEstado((e) => e.nomeDoTime)
  const aoVivo = useEstado((e) => e.aoVivo)
  const pedidos = useEstado((e) => e.aprovacoes.some((a) => a.estado === 'pendente' && !a.reservada))
  const { y, aoRolar } = useRolagemDoTitulo()
  const [busca, setBusca] = useState('')
  const [relendo, setRelendo] = useState(false)

  const agenteDe = (c: Conversa) => (c.agenteId ? agentes.find((a) => a.id === c.agenteId) : undefined)
  const nomeDe = (c: Conversa) => agenteDe(c)?.nome ?? (c.tipo === 'canal' ? `#${c.nome}` : c.nome)
  const lista = useMemo(() => {
    const q = sem(busca.trim())
    const todas = emOrdem(conversas)
    if (!q) return todas
    const nome = (c: Conversa) =>
      agentes.find((a) => a.id === c.agenteId)?.nome ?? (c.tipo === 'canal' ? `#${c.nome}` : c.nome)
    return todas.filter((c) => sem(nome(c)).includes(q) || sem(c.previa?.texto ?? '').includes(q))
  }, [busca, conversas, agentes])
  const fixados = useMemo(
    () =>
      agentes
        .filter((a) => !a.arquivado)
        .sort(
          (a, b) =>
            Number(ATIVOS.has(b.estado)) - Number(ATIVOS.has(a.estado)) || a.nome.localeCompare(b.nome),
        )
        .slice(0, 12),
    [agentes],
  )
  if (!entrou) return <Redirect href="/entrar" />

  const abreAgente = (a: Agente) => {
    const c = conversas.find((x) => x.tipo === 'direta' && x.agenteId === a.id)
    if (c) router.push({ pathname: '/conversa/[id]', params: { id: c.id } })
    else router.push({ pathname: '/agente/[id]', params: { id: a.id } })
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: cores.fundo }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <BarraDoTitulo
        titulo="Conversas"
        y={y}
        esquerda={<BotaoRedondo icone="menu" rotulo="Menu" aoTocar={() => router.push('/menu')} />}
        direita={
          <BotaoRedondo
            icone="file-tray-outline"
            rotulo="Caixa"
            ponto={pedidos}
            aoTocar={() => router.push('/caixa')}
          />
        }
      />
      <Animated.FlatList
        data={lista}
        keyExtractor={(c) => c.id}
        onScroll={aoRolar}
        scrollEventThrottle={16}
        keyboardDismissMode="on-drag"
        itemLayoutAnimation={LinearTransition.duration(220)}
        contentContainerStyle={{ paddingBottom: insets.bottom + 96 }}
        refreshControl={
          <RefreshControl
            refreshing={relendo}
            tintColor={cores.textoSuave}
            progressViewOffset={insets.top + 60}
            onRefresh={() => {
              setRelendo(true)
              void relePainel().finally(() => setRelendo(false))
            }}
          />
        }
        ListHeaderComponent={
          <>
            <TituloGrande titulo="Conversas" legenda={time} y={y} />
            {!aoVivo ? (
              <Animated.View entering={FadeIn} exiting={FadeOut} style={estilos.fora}>
                <View style={[estilos.pontinho, { backgroundColor: cores.atencao }]} />
                <Texto estilo="nota" tom="textoSuave">
                  Reconectando ao seu broto
                </Texto>
              </Animated.View>
            ) : null}
            {!busca && fixados.length ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={estilos.fixados}
              >
                {fixados.map((a, i) => (
                  <Animated.View key={a.id} entering={FadeIn.delay(i * 30).duration(260)}>
                    <Pressionavel
                      accessibilityRole="button"
                      accessibilityLabel={`${a.nome}, ${ESTADO_DO_AGENTE[a.estado].texto}`}
                      onPress={() => abreAgente(a)}
                      vibra
                      escala={0.94}
                      style={estilos.fixado}
                    >
                      <RostoComSelo
                        agente={a}
                        tamanho={70}
                        naoLidas={
                          conversas.find((c) => c.tipo === 'direta' && c.agenteId === a.id)?.naoLidas ?? 0
                        }
                      />
                      <Texto
                        estilo="nomeFixado"
                        numberOfLines={1}
                        style={{ maxWidth: 76, textAlign: 'center' }}
                      >
                        {a.nome}
                      </Texto>
                    </Pressionavel>
                  </Animated.View>
                ))}
              </ScrollView>
            ) : null}
            {lista.length ? (
              <Texto estilo="destaque" style={estilos.secao}>
                {busca ? 'Resultados' : 'Recentes'}
              </Texto>
            ) : null}
          </>
        }
        ListEmptyComponent={
          busca ? (
            <Vazio
              titulo="Nada com esse nome"
              texto="Procure pelo nome do agente, do canal ou por uma palavra da conversa."
            />
          ) : time ? (
            <Vazio titulo="Nenhuma conversa ainda" texto="Toque num agente acima para começar." />
          ) : (
            <EsqueletoDeLista />
          )
        }
        renderItem={({ item: c, index }) => {
          const agente = agenteDe(c)
          const estado = agente ? ESTADO_DO_AGENTE[agente.estado] : null
          const trabalhando = agente && ATIVOS.has(agente.estado)
          return (
            <LinhaDeConversa
              ordem={index}
              agente={agente}
              nome={nomeDe(c)}
              detalhe={agente?.funcao}
              hora={quando(c.ultimaEm ?? c.criadoEm)}
              naoLidas={c.naoLidas ?? 0}
              rotulo={`${nomeDe(c)}${c.naoLidas ? `, ${c.naoLidas} não lidas` : ''}`}
              aoTocar={() => router.push({ pathname: '/conversa/[id]', params: { id: c.id } })}
              previa={
                trabalhando && estado ? (
                  <Texto estilo="detalheConversa" tom={estado.papel} numberOfLines={1}>
                    {agente.atividade || estado.texto}
                  </Texto>
                ) : (
                  c.previa?.texto || c.descricao || ' '
                )
              }
            />
          )
        }}
      />
      <View
        pointerEvents="box-none"
        style={[estilos.pe, { paddingBottom: Math.max(insets.bottom, ESPACO.m) }]}
      >
        <Vidro style={estilos.busca}>
          <Ionicons name="search" size={19} color={cores.textoFraco} />
          <TextInput
            value={busca}
            onChangeText={setBusca}
            placeholder="Buscar conversas"
            placeholderTextColor={cores.textoFraco}
            accessibilityLabel="Buscar conversas"
            returnKeyType="search"
            style={[estilos.entrada, { color: cores.texto }]}
          />
          {busca ? (
            <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(160)}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Limpar busca"
                onPress={() => setBusca('')}
                hitSlop={10}
              >
                <Ionicons name="close-circle" size={20} color={cores.textoFraco} />
              </Pressable>
            </Animated.View>
          ) : null}
        </Vidro>
      </View>
    </KeyboardAvoidingView>
  )
}

const estilos = StyleSheet.create({
  fora: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: LADO + 4,
    paddingBottom: ESPACO.s,
  },
  pontinho: { width: 6, height: 6, borderRadius: 3 },
  fixados: { paddingHorizontal: LADO, gap: ESPACO.m, paddingVertical: ESPACO.s },
  fixado: { alignItems: 'center', gap: 6, width: 76 },
  secao: { paddingHorizontal: LADO + 4, paddingTop: ESPACO.xl, paddingBottom: ESPACO.xs },
  pe: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: LADO },
  busca: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ESPACO.s,
    height: 52,
    borderRadius: 26,
    paddingHorizontal: LADO,
  },
  entrada: { flex: 1, fontSize: 17, height: 52, outlineWidth: 0 },
})
