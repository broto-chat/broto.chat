import type { Execucao } from '@broto/tipos'
import Ionicons from '@expo/vector-icons/Ionicons'
import { router, Stack, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { leEstado, useEstado } from '@/cliente/estado'
import { useCarrega } from '@/ganchos/carga'
import { LinhaAgrupada, Secao } from '@/primitivas/Agrupado'
import { Botao } from '@/primitivas/Botao'
import { BrotoDoAgente } from '@/primitivas/Broto'
import { quando } from '@/primitivas/quando'
import { ESPACO, LADO } from '@/primitivas/ritmo'
import { ESTADO_DA_EXECUCAO, ESTADO_DO_AGENTE } from '@/primitivas/rotulos'
import { Texto } from '@/primitivas/Texto'
import { useAgrupado, useCores } from '@/primitivas/tema'

export default function AgenteTela() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const cores = useCores()
  const agrupado = useAgrupado()
  const agente = useEstado((e) => e.agentes.find((a) => a.id === id))
  const conversa = useEstado((e) => e.conversas.find((c) => c.tipo === 'direta' && c.agenteId === id))
  const [execucoes, setExecucoes] = useState<Execucao[] | null>(null)
  useCarrega(() => {
    const { cliente, workspaceId } = leEstado()
    if (!cliente || !workspaceId || !id) return
    void cliente
      .agente(workspaceId, id)
      .then((r) => setExecucoes(r.execucoes))
      .catch(() => setExecucoes([]))
  }, [id])
  if (!agente) return null
  const e = ESTADO_DO_AGENTE[agente.estado]
  return (
    <ScrollView
      style={{ backgroundColor: agrupado.pagina }}
      contentContainerStyle={estilos.tela}
      contentInsetAdjustmentBehavior="automatic"
    >
      <Stack.Screen options={{ title: '' }} />
      <View style={estilos.topo}>
        <BrotoDoAgente agente={agente} tamanho={112} interativo />
        <Texto estilo="titulo1">{agente.nome}</Texto>
        <Texto estilo="corpo" tom="textoSuave" style={{ textAlign: 'center' }}>
          {agente.funcao}
        </Texto>
        <View style={[estilos.estado, { backgroundColor: agrupado.cartao }]}>
          <View style={[estilos.ponto, { backgroundColor: cores[e.papel] }]} />
          <Texto estilo="nota" tom="textoSuave" numberOfLines={1}>
            {agente.atividade && agente.estado !== 'parado' ? `${e.texto} · ${agente.atividade}` : e.texto}
          </Texto>
        </View>
      </View>
      <View style={estilos.acoes}>
        {conversa ? (
          <Botao
            flex
            rotulo="Conversar"
            icone={<Ionicons name="chatbubble" size={18} color={cores.sobrePrincipal} />}
            aoTocar={() => router.replace({ pathname: '/conversa/[id]', params: { id: conversa.id } })}
          />
        ) : null}
        {agente.maquinaId ? (
          <Botao
            flex
            tipo="tonal"
            rotulo="Ver a tela"
            icone={<Ionicons name="desktop-outline" size={18} color={cores.texto} />}
            aoTocar={() => router.replace({ pathname: '/tela/[agente]', params: { agente: agente.id } })}
          />
        ) : null}
      </View>
      <Secao titulo="Trabalhos recentes">
        {execucoes === null ? (
          <LinhaAgrupada rotulo="Carregando…" />
        ) : execucoes.length ? (
          execucoes.slice(0, 12).map((x) => {
            const st = ESTADO_DA_EXECUCAO[x.estado]
            return (
              <View key={x.id} style={estilos.exec}>
                <View style={[estilos.ponto, { backgroundColor: cores[st.papel] }]} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Texto numberOfLines={1}>{x.titulo || 'Trabalho'}</Texto>
                  <Texto estilo="nota" tom="textoFraco">
                    {st.texto} · {quando(x.atualizadoEm)}
                  </Texto>
                </View>
              </View>
            )
          })
        ) : (
          <LinhaAgrupada rotulo="Nenhum trabalho ainda." />
        )}
      </Secao>
    </ScrollView>
  )
}

const estilos = StyleSheet.create({
  tela: { padding: LADO, gap: ESPACO.xl, paddingBottom: ESPACO.xxl },
  topo: { alignItems: 'center', gap: ESPACO.xs },
  estado: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: ESPACO.m,
    paddingVertical: 6,
    borderRadius: 999,
    marginTop: ESPACO.s,
    maxWidth: '90%',
  },
  ponto: { width: 8, height: 8, borderRadius: 4 },
  acoes: { flexDirection: 'row', gap: ESPACO.s },
  exec: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ESPACO.m,
    paddingHorizontal: LADO,
    paddingVertical: 10,
    minHeight: 56,
  },
})
