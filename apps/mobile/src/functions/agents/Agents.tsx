import { router } from 'expo-router'
import { SectionList, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useEstado } from '@/client/state'
import { t } from '@/common/i18n'
import { BotaoRedondo } from '@/primitives/RoundButton'
import { LinhaDeConversa } from '@/primitives/ConversationLine'
import { ESPACO, LADO } from '@/primitives/rhythm'
import { estadoDoAgente } from '@/primitives/labels'
import { Texto } from '@/primitives/TextBlock'
import { BarraDoTitulo, TituloGrande, useRolagemDoTitulo } from '@/primitives/LargeTitle'
import { useCores } from '@/primitives/theme'
import { Vazio } from '@/primitives/Empty'

const ATIVOS = new Set(['waiting', 'working', 'thinking', 'failed'])

export default function Agentes() {
  const cores = useCores()
  const insets = useSafeAreaInsets()
  const { y, aoRolarJs } = useRolagemDoTitulo()
  const time = useEstado((e) => e.nomeDoTime)
  const agentes = useEstado((e) => e.agentes)
  const conversas = useEstado((e) => e.conversas)
  const lista = agentes.filter((a) => !a.arquivado).sort((a, b) => a.nome.localeCompare(b.nome))
  const agora = lista.filter((a) => ATIVOS.has(a.estado))
  const resto = lista.filter((a) => !ATIVOS.has(a.estado))
  const secoes = [
    ...(agora.length ? [{ titulo: t('agents.now'), data: agora }] : []),
    ...(resto.length ? [{ titulo: t('agents.team'), data: resto }] : []),
  ]
  return (
    <View style={{ flex: 1, backgroundColor: cores.fundo }}>
      <BarraDoTitulo
        titulo={t('agents.title')}
        y={y}
        esquerda={
          <BotaoRedondo icone="chevron-back" rotulo={t('common.back')} aoTocar={() => router.back()} />
        }
      />
      <SectionList
        sections={secoes}
        keyExtractor={(a) => a.id}
        onScroll={aoRolarJs}
        scrollEventThrottle={16}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ paddingBottom: insets.bottom + ESPACO.xl }}
        ListHeaderComponent={<TituloGrande titulo={t('agents.title')} legenda={time} y={y} />}
        ListEmptyComponent={<Vazio titulo={t('agents.empty')} texto={t('agents.emptyHint')} />}
        renderSectionHeader={({ section }) => (
          <Texto estilo="destaque" style={estilos.secao}>
            {section.titulo}
          </Texto>
        )}
        renderItem={({ item: a, index }) => {
          const e = estadoDoAgente(a.estado)
          return (
            <LinhaDeConversa
              ordem={index}
              agente={a}
              nome={a.nome}
              detalhe={a.funcao}
              naoLidas={conversas.find((c) => c.tipo === 'direct' && c.agenteId === a.id)?.naoLidas ?? 0}
              rotulo={`${a.nome}, ${e.texto}`}
              aoTocar={() => router.push({ pathname: '/agente/[id]', params: { id: a.id } })}
              previa={
                <Texto estilo="detalheConversa" tom={e.papel} numberOfLines={1}>
                  {a.atividade && a.estado !== 'idle' ? a.atividade : e.texto}
                </Texto>
              }
            />
          )
        }}
      />
    </View>
  )
}

const estilos = StyleSheet.create({
  secao: { paddingHorizontal: LADO + 4, paddingTop: ESPACO.xl, paddingBottom: ESPACO.xs },
})
