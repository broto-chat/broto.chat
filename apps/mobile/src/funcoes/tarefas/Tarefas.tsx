import type { EstadoTarefa, Tarefa } from '@broto/tipos'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { Pressable, RefreshControl, SectionList, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { leEstado, muda, useEstado } from '@/cliente/estado'
import { t as tr } from '@/comum/i18n'
import { BotaoRedondo } from '@/primitivas/BotaoRedondo'
import { BrotoDoAgente } from '@/primitivas/Broto'
import { EsqueletoDeLista } from '@/primitivas/Esqueleto'
import { quando } from '@/primitivas/quando'
import { CANTO, ESPACO, LADO } from '@/primitivas/ritmo'
import { estadoDaTarefa } from '@/primitivas/rotulos'
import { Texto } from '@/primitivas/Texto'
import { BarraDoTitulo, TituloGrande, useRolagemDoTitulo } from '@/primitivas/TituloGrande'
import { useCores } from '@/primitivas/tema'
import { Vazio } from '@/primitivas/Vazio'

const ORDEM: EstadoTarefa[] = ['revisao', 'fazendo', 'a_fazer', 'feita']

export async function releTarefas() {
  const { cliente, workspaceId } = leEstado()
  if (!cliente || !workspaceId) return
  const tarefas = await cliente.tarefas(workspaceId)
  muda((e) => ({ ...e, tarefas }))
}

export default function Tarefas() {
  const cores = useCores()
  const { y, aoRolarJs } = useRolagemDoTitulo()
  const insets = useSafeAreaInsets()
  const time = useEstado((e) => e.nomeDoTime)
  const tarefas = useEstado((e) => e.tarefas)
  const [lidas, setLidas] = useState(false)
  const agentes = useEstado((e) => e.agentes)
  const [relendo, setRelendo] = useState(false)
  useFocusEffect(
    useCallback(() => {
      void releTarefas()
        .catch(() => {})
        .finally(() => setLidas(true))
    }, []),
  )
  const secoes = ORDEM.map((estado) => ({
    titulo: estadoDaTarefa(estado),
    data: tarefas
      .filter((t) => t.estado === estado && !t.arquivada)
      .sort((a, b) => b.atualizadoEm - a.atualizadoEm)
      .slice(0, estado === 'feita' ? 10 : 100),
  })).filter((s) => s.data.length)

  const linha = (t: Tarefa) => {
    const agente = agentes.find((a) => a.id === t.agenteId)
    const feitos = t.plano.filter((i) => i.feito).length
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.titulo}
        onPress={() => router.push({ pathname: '/tarefa/[id]', params: { id: t.id } })}
        style={({ pressed }) => [
          estilos.cartao,
          {
            backgroundColor: cores.superficie,
            borderColor: t.estado === 'revisao' ? cores.atencao : 'transparent',
            opacity: pressed ? 0.85 : 1,
          },
        ]}
      >
        <View style={estilos.topo}>
          <Texto estilo="destaque" numberOfLines={2} style={{ flex: 1 }}>
            {t.titulo}
          </Texto>
          {t.prioridade === 'alta' ? (
            <Texto estilo="legenda" peso="600" tom="risco">
              ALTA
            </Texto>
          ) : null}
        </View>
        {t.plano.length ? (
          <View style={[estilos.barra, { backgroundColor: cores.elevada }]}>
            <View
              style={{
                width: `${Math.round((feitos / t.plano.length) * 100)}%`,
                height: '100%',
                backgroundColor: cores.pronto,
                borderRadius: 2,
              }}
            />
          </View>
        ) : null}
        <View style={estilos.topo}>
          {agente ? <BrotoDoAgente agente={agente} tamanho={20} /> : null}
          <Texto estilo="nota" tom="textoSuave" style={{ flex: 1 }} numberOfLines={1}>
            {[
              agente?.nome ?? tr('task.noAgent'),
              t.plano.length ? `${feitos} de ${t.plano.length} passos` : '',
              t.provas.length ? `${t.provas.length} ${t.provas.length === 1 ? 'prova' : 'provas'}` : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </Texto>
          <Texto estilo="legenda" tom="textoFraco" numerico>
            #{t.numero} · {quando(t.atualizadoEm)}
          </Texto>
        </View>
      </Pressable>
    )
  }

  return (
    <View style={{ flex: 1, backgroundColor: cores.fundo }}>
      <BarraDoTitulo
        titulo={tr('tasks.title')}
        y={y}
        esquerda={
          <BotaoRedondo icone="chevron-back" rotulo={tr('common.back')} aoTocar={() => router.back()} />
        }
      />
      <SectionList
        onScroll={aoRolarJs}
        scrollEventThrottle={16}
        sections={secoes}
        keyExtractor={(t) => t.id}
        contentContainerStyle={{
          paddingHorizontal: LADO,
          paddingBottom: insets.bottom + ESPACO.xl,
          gap: ESPACO.s,
        }}
        ListHeaderComponent={
          <View style={{ marginHorizontal: -LADO }}>
            <TituloGrande titulo={tr('tasks.title')} legenda={time} y={y} />
          </View>
        }
        stickySectionHeadersEnabled={false}
        refreshControl={
          <RefreshControl
            refreshing={relendo}
            tintColor={cores.textoSuave}
            onRefresh={() => {
              setRelendo(true)
              void releTarefas()
                .catch(() => {})
                .finally(() => setRelendo(false))
            }}
          />
        }
        ListEmptyComponent={
          lidas ? (
            <Vazio titulo={tr('tasks.empty')} texto={tr('tasks.emptyHint')} />
          ) : (
            <EsqueletoDeLista linhas={4} />
          )
        }
        renderSectionHeader={({ section }) => (
          <Texto estilo="destaque" style={estilos.secao}>
            {section.titulo} · {section.data.length}
          </Texto>
        )}
        renderItem={({ item }) => linha(item)}
      />
    </View>
  )
}

const estilos = StyleSheet.create({
  cartao: { padding: LADO, gap: ESPACO.s, borderRadius: CANTO, borderCurve: 'continuous', borderWidth: 1 },
  topo: { flexDirection: 'row', alignItems: 'center', gap: ESPACO.s },
  barra: { height: 4, borderRadius: 2, overflow: 'hidden' },
  secao: { marginTop: ESPACO.l, marginBottom: ESPACO.xs },
})
