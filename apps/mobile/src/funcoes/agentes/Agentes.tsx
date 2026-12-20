import { router } from 'expo-router'
import { SectionList, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useEstado } from '@/cliente/estado'
import { BotaoRedondo } from '@/primitivas/BotaoRedondo'
import { LinhaDeConversa } from '@/primitivas/LinhaDeConversa'
import { ESPACO, LADO } from '@/primitivas/ritmo'
import { ESTADO_DO_AGENTE } from '@/primitivas/rotulos'
import { Texto } from '@/primitivas/Texto'
import { BarraDoTitulo, TituloGrande, useRolagemDoTitulo } from '@/primitivas/TituloGrande'
import { useCores } from '@/primitivas/tema'
import { Vazio } from '@/primitivas/Vazio'

const ATIVOS = new Set(['esperando', 'trabalhando', 'pensando', 'falhou'])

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
    ...(agora.length ? [{ titulo: 'Agora', data: agora }] : []),
    ...(resto.length ? [{ titulo: 'Time', data: resto }] : []),
  ]
  return (
    <View style={{ flex: 1, backgroundColor: cores.fundo }}>
      <BarraDoTitulo
        titulo="Agentes"
        y={y}
        esquerda={<BotaoRedondo icone="chevron-back" rotulo="Voltar" aoTocar={() => router.back()} />}
      />
      <SectionList
        sections={secoes}
        keyExtractor={(a) => a.id}
        onScroll={aoRolarJs}
        scrollEventThrottle={16}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ paddingBottom: insets.bottom + ESPACO.xl }}
        ListHeaderComponent={<TituloGrande titulo="Agentes" legenda={time} y={y} />}
        ListEmptyComponent={<Vazio titulo="Nenhum agente ainda" texto="Crie o primeiro no computador." />}
        renderSectionHeader={({ section }) => (
          <Texto estilo="destaque" style={estilos.secao}>
            {section.titulo}
          </Texto>
        )}
        renderItem={({ item: a, index }) => {
          const e = ESTADO_DO_AGENTE[a.estado]
          return (
            <LinhaDeConversa
              ordem={index}
              agente={a}
              nome={a.nome}
              detalhe={a.funcao}
              naoLidas={conversas.find((c) => c.tipo === 'direta' && c.agenteId === a.id)?.naoLidas ?? 0}
              rotulo={`${a.nome}, ${e.texto}`}
              aoTocar={() => router.push({ pathname: '/agente/[id]', params: { id: a.id } })}
              previa={
                <Texto estilo="detalheConversa" tom={e.papel} numberOfLines={1}>
                  {a.atividade && a.estado !== 'parado' ? a.atividade : e.texto}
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
