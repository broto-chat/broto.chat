import type { Task } from '@broto/types'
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
import { change, readState, useAppState } from '@/client/state'
import { currentLanguage, t as tr } from '@/common/i18n'
import { AgentBroto } from '@/primitives/Broto'
import { Button } from '@/primitives/Button'
import { Section } from '@/primitives/Grouped'
import { taskState } from '@/primitives/labels'
import { SIDE, SPACE } from '@/primitives/rhythm'
import { TextBlock } from '@/primitives/TextBlock'
import { useColors, useGrouped } from '@/primitives/theme'
import { when } from '@/primitives/when'
import { sendComment } from './comment'

export default function TaskScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const colors = useColors()
  const grouped = useGrouped()
  const t = useAppState((e) => e.tarefas.find((x) => x.id === id))
  const agents = useAppState((e) => e.agentes)
  const person = useAppState((e) => e.pessoa)
  const [comentario, setComment] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  if (!t) return null
  const agent = agents.find((a) => a.id === t.agenteId)

  const does = async (f: (ws: string) => Promise<unknown>) => {
    const { workspaceId } = readState()
    if (!workspaceId) return
    setBusy(true)
    setError('')
    try {
      const r = await f(workspaceId)
      if (r && typeof r === 'object' && 'numero' in r) {
        const fresh = r as Task
        change((e) => ({ ...e, tarefas: e.tarefas.map((x) => (x.id === fresh.id ? fresh : x)) }))
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : tr('chat.failed'))
    } finally {
      setBusy(false)
    }
  }
  const client = () => readState().cliente
  const comenta = () => {
    const text = comentario.trim()
    const c = client()
    if (!text || !c) return
    void does((ws) => sendComment(text, setComment, (body) => c.comentaTarefa(ws, t.id, body)))
  }
  const review = t.estado === 'review'

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        style={{ backgroundColor: grouped.pagina }}
        contentContainerStyle={styles.tela}
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
      >
        <Stack.Screen options={{ title: tr('task.title', { n: t.numero }) }} />
        <View style={{ gap: SPACE.s }}>
          <View style={styles.linha}>
            <View style={[styles.estado, { backgroundColor: review ? colors.atencao : colors.superficie }]}>
              <TextBlock
                estilo="legenda"
                peso="600"
                style={{ color: review ? colors.moldura : colors.textoSuave }}
              >
                {taskState(t.estado).toUpperCase()}
              </TextBlock>
            </View>
            {t.prioridade === 'high' ? (
              <TextBlock estilo="legenda" peso="600" tom="risco">
                {tr('task.highPriority')}
              </TextBlock>
            ) : null}
          </View>
          <TextBlock estilo="titulo2">{t.titulo}</TextBlock>
          <View style={styles.linha}>
            {agent ? <AgentBroto agente={agent} tamanho={22} /> : null}
            <TextBlock estilo="subtitulo" tom="textoSuave">
              {[
                agent?.nome ?? tr('task.noAgent'),
                t.prazo
                  ? tr('task.due', {
                      date: new Date(t.prazo).toLocaleDateString(currentLanguage(), {
                        day: '2-digit',
                        month: '2-digit',
                      }),
                    })
                  : '',
                tr('task.updated', { when: when(t.atualizadoEm) }),
              ]
                .filter(Boolean)
                .join(' · ')}
            </TextBlock>
          </View>
        </View>

        {review ? (
          <Button
            rotulo={tr('task.approveDone')}
            ocupado={busy}
            aoTocar={() => {
              const c = client()
              if (c) void does((ws) => c.mudaTarefa(ws, t.id, { estado: 'done' }))
            }}
          />
        ) : null}
        {t.estado === 'todo' && t.agenteId ? (
          <Button
            rotulo={tr('task.askStart', { name: agent?.nome ?? tr('task.theAgent') })}
            ocupado={busy}
            aoTocar={() => {
              const c = client()
              if (c) void does((ws) => c.comecaTarefa(ws, t.id))
            }}
          />
        ) : null}
        {error ? (
          <TextBlock estilo="subtitulo" tom="erro">
            {error}
          </TextBlock>
        ) : null}

        {t.descricao ? (
          <Section titulo={tr('task.description')}>
            <TextBlock selectable style={styles.bloco}>
              {t.descricao}
            </TextBlock>
          </Section>
        ) : null}

        {t.plano.length ? (
          <Section
            titulo={tr('task.plan', { done: t.plano.filter((i) => i.feito).length, total: t.plano.length })}
          >
            {t.plano.map((i) => (
              <View key={i.id} style={styles.item}>
                <Ionicons
                  name={i.feito ? 'checkmark-circle' : 'ellipse-outline'}
                  size={22}
                  color={i.feito ? colors.pronto : colors.textoFraco}
                />
                <View style={{ flex: 1 }}>
                  <TextBlock>{i.texto}</TextBlock>
                  {i.feito && i.verificacao ? (
                    <TextBlock estilo="nota" tom="textoFraco">
                      {i.verificacao}
                    </TextBlock>
                  ) : null}
                </View>
              </View>
            ))}
          </Section>
        ) : null}

        {t.provas.length ? (
          <Section titulo={tr('task.proofs', { n: t.provas.length })}>
            {t.provas.map((p) => (
              <View key={p.id} style={styles.item}>
                <Ionicons
                  name={
                    p.tipo === 'imagem'
                      ? 'image-outline'
                      : p.tipo === 'video'
                        ? 'videocam-outline'
                        : 'terminal-outline'
                  }
                  size={20}
                  color={colors.textoSuave}
                />
                <View style={{ flex: 1, gap: 2 }}>
                  <TextBlock>{p.titulo}</TextBlock>
                  {p.texto ? (
                    <TextBlock
                      estilo="legenda"
                      tom="textoSuave"
                      numberOfLines={6}
                      style={{ fontFamily: 'Menlo' }}
                    >
                      {p.texto}
                    </TextBlock>
                  ) : null}
                </View>
              </View>
            ))}
          </Section>
        ) : null}

        <Section titulo={tr('task.comments')}>
          {t.comentarios.map((c) => {
            const nome =
              c.autorTipo === 'agent'
                ? (agents.find((a) => a.id === c.autorId)?.nome ?? tr('task.agent'))
                : c.autorId === person?.id
                  ? tr('task.you')
                  : tr('task.someone')
            return (
              <View key={c.id} style={styles.bloco}>
                <TextBlock estilo="nota" tom="textoFraco">
                  {nome} · {when(c.em)}
                </TextBlock>
                <TextBlock>{c.texto}</TextBlock>
              </View>
            )
          })}
          <View style={[styles.item, { paddingVertical: SPACE.s }]}>
            <TextInput
              value={comentario}
              onChangeText={setComment}
              placeholder={review ? tr('task.askAdjust') : tr('task.writeComment')}
              placeholderTextColor={colors.textoFraco}
              accessibilityLabel={tr('task.comment')}
              onSubmitEditing={comenta}
              style={[styles.entrada, { color: colors.texto }]}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr('task.commentAction')}
              disabled={!comentario.trim() || busy}
              onPress={comenta}
              style={[styles.enviar, { backgroundColor: comentario.trim() ? colors.acento : colors.elevada }]}
            >
              <Ionicons
                name="arrow-up"
                size={18}
                color={comentario.trim() ? colors.sobreAcento : colors.textoFraco}
              />
            </Pressable>
          </View>
        </Section>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  tela: { padding: SIDE, gap: SPACE.xl, paddingBottom: SPACE.xxl },
  linha: { flexDirection: 'row', alignItems: 'center', gap: SPACE.s, flexWrap: 'wrap' },
  estado: { paddingHorizontal: SPACE.s, paddingVertical: 3, borderRadius: 6 },
  bloco: { paddingHorizontal: SIDE, paddingVertical: SPACE.m, gap: 2 },
  item: {
    flexDirection: 'row',
    gap: SPACE.m,
    alignItems: 'flex-start',
    paddingHorizontal: SIDE,
    paddingVertical: SPACE.m,
  },
  entrada: { flex: 1, fontSize: 16, minHeight: 36 },
  enviar: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
})
