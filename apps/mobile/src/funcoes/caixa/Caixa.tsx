import { type Aprovacao, type ItemCaixa, SEGURAR_MIN_MS } from '@broto/tipos'
import Ionicons from '@expo/vector-icons/Ionicons'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { Pressable, RefreshControl, SectionList, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { leEstado, muda, useEstado } from '@/cliente/estado'
import { t } from '@/comum/i18n'
import { useCarrega } from '@/ganchos/carga'
import { Botao } from '@/primitivas/Botao'
import { BotaoRedondo } from '@/primitivas/BotaoRedondo'
import { BotaoSegurar } from '@/primitivas/BotaoSegurar'
import { BrotoDoAgente } from '@/primitivas/Broto'
import { EsqueletoDeLista } from '@/primitivas/Esqueleto'
import { quando } from '@/primitivas/quando'
import { CANTO, ESPACO, LADO } from '@/primitivas/ritmo'
import { Texto } from '@/primitivas/Texto'
import { BarraDoTitulo, TituloGrande, useRolagemDoTitulo } from '@/primitivas/TituloGrande'
import { useCores } from '@/primitivas/tema'
import { Vazio } from '@/primitivas/Vazio'

const ICONE: Partial<Record<ItemCaixa['tipo'], React.ComponentProps<typeof Ionicons>['name']>> = {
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

export default function Caixa() {
  const cores = useCores()
  const { y, aoRolarJs } = useRolagemDoTitulo()
  const insets = useSafeAreaInsets()
  const time = useEstado((e) => e.nomeDoTime)
  const agentes = useEstado((e) => e.agentes)
  const aprovacoes = useEstado((e) => e.aprovacoes)
  const [itens, setItens] = useState<ItemCaixa[] | null>(null)
  const [relendo, setRelendo] = useState(false)
  const [erro, setErro] = useState('')
  const [decidindo, setDecidindo] = useState<string | null>(null)

  const le = useCallback(async () => {
    const { cliente, workspaceId } = leEstado()
    if (!cliente || !workspaceId) return
    try {
      const c = await cliente.caixa(workspaceId)
      setItens(c.itens)
      setErro('')
    } catch {
      setErro(t('inbox.loadError'))
    }
  }, [])

  useFocusEffect(
    useCallback(() => {
      void le()
    }, [le]),
  )
  const pedidosEEstados = aprovacoes.map((a) => `${a.id}:${a.estado}`).join()
  useCarrega(() => le(), [pedidosEEstados])

  const decide = async (ap: Aprovacao, decisao: 'aprovada' | 'recusada', segurouMs?: number) => {
    const { cliente, workspaceId } = leEstado()
    if (!cliente || !workspaceId) return
    setDecidindo(ap.id)
    try {
      const nova = await cliente.decide(
        workspaceId,
        ap.id,
        decisao,
        segurouMs !== undefined ? { metodo: 'segurar', segurouMs } : { metodo: 'toque' },
        ap.versao,
      )
      muda((e) => ({ ...e, aprovacoes: e.aprovacoes.map((x) => (x.id === nova.id ? nova : x)) }))
      await le()
    } catch (e) {
      setErro(e instanceof Error ? e.message : t('chat.failed'))
    } finally {
      setDecidindo(null)
    }
  }

  const abre = (i: ItemCaixa) => {
    if (i.alvo.tela === 'conversa')
      router.push({ pathname: '/conversa/[id]', params: { id: i.alvo.conversaId } })
    else if (i.alvo.tela === 'tarefa')
      router.push({ pathname: '/tarefa/[id]', params: { id: i.alvo.tarefaId } })
    else if (i.alvo.tela === 'aprovar') {
      const alvo = i.alvo
      const ap = aprovacoes.find((a) => a.id === alvo.aprovacaoId)
      if (ap?.conversaId) router.push({ pathname: '/conversa/[id]', params: { id: ap.conversaId } })
    }
  }

  const pendentes = (itens ?? []).filter((i) => i.pendente)
  const resto = (itens ?? []).filter((i) => !i.pendente)
  const secoes = [
    ...(pendentes.length ? [{ chave: 'espera', titulo: t('inbox.waiting'), data: pendentes }] : []),
    ...(resto.length ? [{ chave: 'novidades', titulo: t('inbox.news'), data: resto }] : []),
  ]

  return (
    <View style={{ flex: 1, backgroundColor: cores.fundo }}>
      <BarraDoTitulo
        titulo={t('inbox.title')}
        y={y}
        esquerda={
          <BotaoRedondo icone="chevron-back" rotulo={t('common.back')} aoTocar={() => router.back()} />
        }
      />
      <SectionList
        onScroll={aoRolarJs}
        scrollEventThrottle={16}
        sections={secoes}
        keyExtractor={(i) => i.chave}
        contentContainerStyle={{
          paddingHorizontal: LADO,
          paddingBottom: insets.bottom + ESPACO.xl,
          gap: ESPACO.s,
        }}
        stickySectionHeadersEnabled={false}
        refreshControl={
          <RefreshControl
            refreshing={relendo}
            tintColor={cores.textoSuave}
            onRefresh={() => {
              setRelendo(true)
              void le().finally(() => setRelendo(false))
            }}
          />
        }
        ListHeaderComponent={
          <>
            <View style={{ marginHorizontal: -LADO }}>
              <TituloGrande titulo={t('inbox.title')} legenda={time} y={y} />
            </View>
            {erro ? (
              <Texto estilo="nota" tom="erro" style={{ paddingVertical: ESPACO.s }}>
                {erro}
              </Texto>
            ) : null}
          </>
        }
        ListEmptyComponent={
          itens === null ? (
            <EsqueletoDeLista linhas={4} />
          ) : (
            <Vazio titulo={t('inbox.emptyTitle')} texto={t('inbox.emptyHint')} />
          )
        }
        renderSectionHeader={({ section }) => (
          <View style={estilos.secao}>
            {section.chave === 'espera' ? (
              <View style={[estilos.ponto, { backgroundColor: cores.atencao }]} />
            ) : null}
            <Texto estilo="destaque">
              {section.titulo} · {section.data.length}
            </Texto>
          </View>
        )}
        renderItem={({ item: i }) => {
          const agente = agentes.find((a) => a.id === i.agenteId)
          const alvo = i.alvo
          const ap = alvo.tela === 'aprovar' ? aprovacoes.find((a) => a.id === alvo.aprovacaoId) : undefined
          const decideAqui = ap && ap.estado === 'pendente' && !ap.reservada && ap.ferramenta !== 'perguntar'
          const icone = ICONE[i.tipo]
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={i.titulo}
              onPress={() => abre(i)}
              style={({ pressed }) => [
                estilos.cartao,
                {
                  backgroundColor: cores.superficie,
                  borderColor: i.pendente ? cores.atencao : 'transparent',
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <View style={estilos.topo}>
                {agente ? (
                  <BrotoDoAgente agente={agente} tamanho={34} />
                ) : icone ? (
                  <View style={[estilos.icone, { backgroundColor: cores.elevada }]}>
                    <Ionicons name={icone} size={18} color={cores.textoSuave} />
                  </View>
                ) : null}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Texto estilo="destaque" numberOfLines={2}>
                    {i.titulo}
                  </Texto>
                  <Texto estilo="nota" tom="textoFraco" numberOfLines={1}>
                    {[i.onde ?? i.autor, quando(i.em)].filter(Boolean).join(' · ')}
                  </Texto>
                </View>
              </View>
              {i.texto ? (
                <Texto estilo="subtitulo" tom="textoSuave" numberOfLines={4}>
                  {i.texto}
                </Texto>
              ) : null}
              {ap?.motivo && decideAqui ? (
                <Texto estilo="legenda" tom="textoFraco">
                  {ap.motivo}
                </Texto>
              ) : null}
              {decideAqui && ap ? (
                <View style={estilos.acoes}>
                  <Botao
                    flex
                    tipo="tonal"
                    rotulo={t('inbox.reject')}
                    desligado={decidindo === ap.id}
                    aoTocar={() => void decide(ap, 'recusada')}
                  />
                  {ap.irreversivel ? (
                    <BotaoSegurar
                      rotulo={t('inbox.holdApprove')}
                      ms={SEGURAR_MIN_MS}
                      desligado={decidindo === ap.id}
                      aoCompletar={(ms) => void decide(ap, 'aprovada', ms)}
                    />
                  ) : (
                    <Botao
                      flex
                      rotulo={t('inbox.approve')}
                      ocupado={decidindo === ap.id}
                      aoTocar={() => void decide(ap, 'aprovada')}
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

const estilos = StyleSheet.create({
  cartao: { padding: LADO, gap: ESPACO.s, borderRadius: CANTO, borderCurve: 'continuous', borderWidth: 1 },
  topo: { flexDirection: 'row', alignItems: 'center', gap: ESPACO.m },
  icone: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  acoes: { flexDirection: 'row', gap: ESPACO.s, marginTop: ESPACO.xs },
  secao: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: ESPACO.l, marginBottom: ESPACO.xs },
  ponto: { width: 8, height: 8, borderRadius: 4 },
})
