import type { Tarefa } from '@broto/tipos'
import Ionicons from '@expo/vector-icons/Ionicons'
import { Stack, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native'
import { leEstado, muda, useEstado } from '@/cliente/estado'
import { Secao } from '@/primitivas/Agrupado'
import { Botao } from '@/primitivas/Botao'
import { BrotoDoAgente } from '@/primitivas/Broto'
import { quando } from '@/primitivas/quando'
import { ESPACO, LADO } from '@/primitivas/ritmo'
import { ESTADO_DA_TAREFA } from '@/primitivas/rotulos'
import { Texto } from '@/primitivas/Texto'
import { useAgrupado, useCores } from '@/primitivas/tema'

export default function TarefaTela() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const cores = useCores()
  const agrupado = useAgrupado()
  const t = useEstado((e) => e.tarefas.find((x) => x.id === id))
  const agentes = useEstado((e) => e.agentes)
  const pessoa = useEstado((e) => e.pessoa)
  const [comentario, setComentario] = useState('')
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  if (!t) return null
  const agente = agentes.find((a) => a.id === t.agenteId)

  const faz = async (f: (ws: string) => Promise<unknown>) => {
    const { workspaceId } = leEstado()
    if (!workspaceId) return
    setOcupado(true)
    setErro('')
    try {
      const r = await f(workspaceId)
      if (r && typeof r === 'object' && 'numero' in r) {
        const nova = r as Tarefa
        muda((e) => ({ ...e, tarefas: e.tarefas.map((x) => (x.id === nova.id ? nova : x)) }))
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi.')
    } finally {
      setOcupado(false)
    }
  }
  const cliente = () => leEstado().cliente
  const comenta = () => {
    const texto = comentario.trim()
    const c = cliente()
    if (!texto || !c) return
    setComentario('')
    void faz((ws) => c.comentaTarefa(ws, t.id, texto))
  }
  const revisao = t.estado === 'revisao'

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        style={{ backgroundColor: agrupado.pagina }}
        contentContainerStyle={estilos.tela}
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
      >
        <Stack.Screen options={{ title: `Tarefa #${t.numero}` }} />
        <View style={{ gap: ESPACO.s }}>
          <View style={estilos.linha}>
            <View style={[estilos.estado, { backgroundColor: revisao ? cores.atencao : cores.superficie }]}>
              <Texto
                estilo="legenda"
                peso="600"
                style={{ color: revisao ? cores.moldura : cores.textoSuave }}
              >
                {ESTADO_DA_TAREFA[t.estado].toUpperCase()}
              </Texto>
            </View>
            {t.prioridade === 'alta' ? (
              <Texto estilo="legenda" peso="600" tom="risco">
                PRIORIDADE ALTA
              </Texto>
            ) : null}
          </View>
          <Texto estilo="titulo2">{t.titulo}</Texto>
          <View style={estilos.linha}>
            {agente ? <BrotoDoAgente agente={agente} tamanho={22} /> : null}
            <Texto estilo="subtitulo" tom="textoSuave">
              {[
                agente?.nome ?? 'Sem agente',
                t.prazo
                  ? `prazo ${new Date(t.prazo).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}`
                  : '',
                `atualizada ${quando(t.atualizadoEm)}`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Texto>
          </View>
        </View>

        {revisao ? (
          <Botao
            rotulo="Aprovar e concluir"
            ocupado={ocupado}
            aoTocar={() => {
              const c = cliente()
              if (c) void faz((ws) => c.mudaTarefa(ws, t.id, { estado: 'feita' }))
            }}
          />
        ) : null}
        {t.estado === 'a_fazer' && t.agenteId ? (
          <Botao
            rotulo={`Pedir para ${agente?.nome ?? 'o agente'} começar`}
            ocupado={ocupado}
            aoTocar={() => {
              const c = cliente()
              if (c) void faz((ws) => c.comecaTarefa(ws, t.id))
            }}
          />
        ) : null}
        {erro ? (
          <Texto estilo="subtitulo" tom="erro">
            {erro}
          </Texto>
        ) : null}

        {t.descricao ? (
          <Secao titulo="Descrição">
            <Texto selectable style={estilos.bloco}>
              {t.descricao}
            </Texto>
          </Secao>
        ) : null}

        {t.plano.length ? (
          <Secao titulo={`Plano · ${t.plano.filter((i) => i.feito).length} de ${t.plano.length}`}>
            {t.plano.map((i) => (
              <View key={i.id} style={estilos.item}>
                <Ionicons
                  name={i.feito ? 'checkmark-circle' : 'ellipse-outline'}
                  size={22}
                  color={i.feito ? cores.pronto : cores.textoFraco}
                />
                <View style={{ flex: 1 }}>
                  <Texto>{i.texto}</Texto>
                  {i.feito && i.verificacao ? (
                    <Texto estilo="nota" tom="textoFraco">
                      {i.verificacao}
                    </Texto>
                  ) : null}
                </View>
              </View>
            ))}
          </Secao>
        ) : null}

        {t.provas.length ? (
          <Secao titulo={`Provas · ${t.provas.length}`}>
            {t.provas.map((p) => (
              <View key={p.id} style={estilos.item}>
                <Ionicons
                  name={
                    p.tipo === 'imagem'
                      ? 'image-outline'
                      : p.tipo === 'video'
                        ? 'videocam-outline'
                        : 'terminal-outline'
                  }
                  size={20}
                  color={cores.textoSuave}
                />
                <View style={{ flex: 1, gap: 2 }}>
                  <Texto>{p.titulo}</Texto>
                  {p.texto ? (
                    <Texto
                      estilo="legenda"
                      tom="textoSuave"
                      numberOfLines={6}
                      style={{ fontFamily: 'Menlo' }}
                    >
                      {p.texto}
                    </Texto>
                  ) : null}
                </View>
              </View>
            ))}
          </Secao>
        ) : null}

        <Secao titulo="Comentários">
          {t.comentarios.map((c) => {
            const nome =
              c.autorTipo === 'agente'
                ? (agentes.find((a) => a.id === c.autorId)?.nome ?? 'Agente')
                : c.autorId === pessoa?.id
                  ? 'Você'
                  : 'Alguém do time'
            return (
              <View key={c.id} style={estilos.bloco}>
                <Texto estilo="nota" tom="textoFraco">
                  {nome} · {quando(c.em)}
                </Texto>
                <Texto>{c.texto}</Texto>
              </View>
            )
          })}
          <View style={[estilos.item, { paddingVertical: ESPACO.s }]}>
            <TextInput
              value={comentario}
              onChangeText={setComentario}
              placeholder={revisao ? 'Peça um ajuste' : 'Escreva um comentário'}
              placeholderTextColor={cores.textoFraco}
              accessibilityLabel="Comentário"
              onSubmitEditing={comenta}
              style={[estilos.entrada, { color: cores.texto }]}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Comentar"
              disabled={!comentario.trim() || ocupado}
              onPress={comenta}
              style={[estilos.enviar, { backgroundColor: comentario.trim() ? cores.acento : cores.elevada }]}
            >
              <Ionicons
                name="arrow-up"
                size={18}
                color={comentario.trim() ? cores.sobreAcento : cores.textoFraco}
              />
            </Pressable>
          </View>
        </Secao>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const estilos = StyleSheet.create({
  tela: { padding: LADO, gap: ESPACO.xl, paddingBottom: ESPACO.xxl },
  linha: { flexDirection: 'row', alignItems: 'center', gap: ESPACO.s, flexWrap: 'wrap' },
  estado: { paddingHorizontal: ESPACO.s, paddingVertical: 3, borderRadius: 6 },
  bloco: { paddingHorizontal: LADO, paddingVertical: ESPACO.m, gap: 2 },
  item: {
    flexDirection: 'row',
    gap: ESPACO.m,
    alignItems: 'flex-start',
    paddingHorizontal: LADO,
    paddingVertical: ESPACO.m,
  },
  entrada: { flex: 1, fontSize: 16, minHeight: 36 },
  enviar: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
})
