import type { Agent } from '@broto/types'
import { useRef, useState } from 'react'
import { api } from '../../../cliente/api'
import { speech } from '../../../cliente/speech'
import { t, useT } from '../../../comum/i18n'
import { openMicrophone, prepareDictation } from '../../../comum/liveDictation'
import { useEvent } from '../../../ganchos/event'
import { useDropMicrophoneOnExit } from '../../../ganchos/microphone'
import { useNotices } from '../../../ganchos/notices'
import { usePreference } from '../../../ganchos/preference'
import { useSpeechPreference } from '../../../ganchos/speechPreference'
import { Broto } from '../../../primitivas/Broto'
import { Icon } from '../../../primitivas/Icon'
import { noticesNotify } from '../../../primitivas/Notices'
import { type Touch, type VoiceMode, VoiceSession, type VoiceState } from './voiceSession'

export function stateText(state: VoiceState, mode: VoiceMode, name: string): string {
  if (state === 'preparando') return t('chat.voice.preparing')
  if (state === 'entendendo') return t('chat.voice.understanding')
  if (state === 'pensando') return t('chat.voice.thinking', { nome: name })
  if (state === 'falando') return t('chat.voice.speaking', { nome: name })
  if (state === 'parada') return t('chat.voice.stopped')
  return mode === 'segurar' ? t('chat.voice.hold') : t('chat.voice.ready')
}

function playAudio(audio: Blob): Touch {
  const url = URL.createObjectURL(audio)
  const el = new Audio(url)
  let end = () => {}
  const finished = new Promise<void>((ok) => {
    end = () => {
      URL.revokeObjectURL(url)
      ok()
    }
  })
  el.onended = end
  el.onerror = end
  void el.play().catch(end)
  return {
    terminou: finished,
    pausa: () => el.pause(),
    retoma: () => void el.play().catch(end),
    para: () => {
      el.pause()
      end()
    },
  }
}

const isField = (t: EventTarget | null) =>
  (t as HTMLElement | null)?.closest?.('textarea, input, select, [contenteditable="true"]') != null

export function ConversationVoice({
  ws,
  conversaId,
  agente,
}: {
  ws: string
  conversaId: string
  agente: Agent
}) {
  const { t } = useT()
  const [state, setState] = useState<VoiceState | null>(null)
  const [mode, setMode] = usePreference<VoiceMode>('voz-modo', 'maos-livres')
  const pref = useSpeechPreference()
  const session = useRef<VoiceSession | null>(null)
  const level = useRef<HTMLSpanElement>(null)

  const exit = () => {
    session.current?.encerra()
    session.current = null
    setState(null)
  }
  useDropMicrophoneOnExit(exit)

  const start = async () => {
    if (session.current) return
    setState('preparando')
    const { motivo } = await prepareDictation(ws)
    if (motivo) {
      setState(null)
      return noticesNotify(motivo, { erro: true })
    }
    const voice = await api.voz(ws).catch(() => null)
    const readySpeech = voice?.fala?.estado === 'pronto'
    if (!readySpeech) noticesNotify(t('chat.voice.downloadVoice'))
    const s = new VoiceSession(
      {
        abreMicrofone: openMicrophone,
        dita: (wav) => api.dita(ws, wav),
        envia: async (text) => {
          await api.envia(ws, conversaId, text)
        },
        fala: readySpeech
          ? (text, quick) =>
              speech.audio(ws, {
                texto: text,
                voz: pref.voz,
                velocidade: Number(pref.velocidade),
                rapido: quick,
              })
          : null,
        toca: playAudio,
        aoMudar: (e) => setState(e === 'parada' ? null : e),
        aoNivel: (n) => level.current?.style.setProperty('--nivel', n.toFixed(2)),
        aoErro: (m) => noticesNotify(m, { erro: true }),
      },
      mode,
    )
    session.current = s
    await s.start()
  }

  useNotices((a) => {
    if (a.tipo !== 'mensagem' || a.conversaId !== conversaId) return
    const m = a.mensagem
    if (m.threadId || m.autorTipo !== 'agent' || !m.texto) return
    session.current?.receiveResponse(m.id, m.texto, m.criadoEm)
  }, state !== null)

  const hold = state !== null && mode === 'segurar'
  useEvent(
    'janela',
    'keydown',
    (e) => {
      if (e.code !== 'Space' || e.repeat || isField(e.target)) return
      e.preventDefault()
      session.current?.holdToSpeak()
    },
    { ligado: hold },
  )
  useEvent(
    'janela',
    'keyup',
    (e) => {
      if (e.code !== 'Space' || isField(e.target)) return
      e.preventDefault()
      session.current?.releaseToSpeak()
    },
    { ligado: hold },
  )

  const swapMode = () => {
    const fresh: VoiceMode = mode === 'segurar' ? 'maos-livres' : 'segurar'
    setMode(fresh)
    if (session.current) session.current.modo = fresh
  }

  if (state === null)
    return (
      <button
        type="button"
        className="conversa-menu-linha"
        aria-label={t('chat.voice.talkTo', { nome: agente.nome })}
        onClick={start}
      >
        <span>{t('chat.voice.talkTo', { nome: agente.nome })}</span>
      </button>
    )

  return (
    <section className={`barra-voz estado-${state}`} aria-label={t('chat.voice.label')}>
      <span className="barra-voz-broto">
        <Broto
          cor={agente.cor}
          agenteId={agente.id}
          tamanho={26}
          estado={state === 'pensando' ? 'thinking' : 'idle'}
        />
      </span>
      <span className="barra-voz-nivel" ref={level} aria-hidden="true" />
      <span className="barra-voz-estado" aria-live="polite">
        {stateText(state, mode, agente.nome)}
      </span>
      <button
        type="button"
        className="barra-voz-botao barra-voz-modo"
        aria-pressed={mode === 'segurar'}
        title={mode === 'segurar' ? t('chat.voice.toHandsFree') : t('chat.voice.toHold')}
        onClick={swapMode}
      >
        {mode === 'segurar' ? t('chat.voice.holdSpace') : t('chat.voice.handsFree')}
      </button>
      {state === 'falando' && (
        <button
          type="button"
          className="barra-voz-botao"
          aria-label={t('chat.voice.stopSpeech')}
          title={t('chat.voice.stopSpeech')}
          onClick={() => session.current?.silenceEverything()}
        >
          <Icon nome="parar" tamanho={14} />
        </button>
      )}
      <button
        type="button"
        className="barra-voz-botao"
        aria-label={t('chat.voice.leave')}
        title={t('chat.voice.leave')}
        onClick={exit}
      >
        <Icon nome="x" tamanho={14} />
      </button>
    </section>
  )
}
