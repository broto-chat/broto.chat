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
import { type EstadoDaVoz, type ModoDaVoz, SessaoDeVoz, type Toque } from './sessaoDeVoz'

export function textoDoEstado(estado: EstadoDaVoz, modo: ModoDaVoz, nome: string): string {
  if (estado === 'preparando') return t('chat.voice.preparing')
  if (estado === 'entendendo') return t('chat.voice.understanding')
  if (estado === 'pensando') return t('chat.voice.thinking', { nome })
  if (estado === 'falando') return t('chat.voice.speaking', { nome })
  if (estado === 'parada') return t('chat.voice.stopped')
  return modo === 'segurar' ? t('chat.voice.hold') : t('chat.voice.ready')
}

function tocaAudio(audio: Blob): Toque {
  const url = URL.createObjectURL(audio)
  const el = new Audio(url)
  let fim = () => {}
  const terminou = new Promise<void>((ok) => {
    fim = () => {
      URL.revokeObjectURL(url)
      ok()
    }
  })
  el.onended = fim
  el.onerror = fim
  void el.play().catch(fim)
  return {
    terminou,
    pausa: () => el.pause(),
    retoma: () => void el.play().catch(fim),
    para: () => {
      el.pause()
      fim()
    },
  }
}

const ehCampo = (t: EventTarget | null) =>
  (t as HTMLElement | null)?.closest?.('textarea, input, select, [contenteditable="true"]') != null

export function VozNaConversa({ ws, conversaId, agente }: { ws: string; conversaId: string; agente: Agent }) {
  const { t } = useT()
  const [estado, setEstado] = useState<EstadoDaVoz | null>(null)
  const [modo, setModo] = usePreference<ModoDaVoz>('voz-modo', 'maos-livres')
  const pref = useSpeechPreference()
  const sessao = useRef<SessaoDeVoz | null>(null)
  const nivel = useRef<HTMLSpanElement>(null)

  const sai = () => {
    sessao.current?.encerra()
    sessao.current = null
    setEstado(null)
  }
  useDropMicrophoneOnExit(sai)

  const comeca = async () => {
    if (sessao.current) return
    setEstado('preparando')
    const { motivo } = await prepareDictation(ws)
    if (motivo) {
      setEstado(null)
      return noticesNotify(motivo, { erro: true })
    }
    const voz = await api.voz(ws).catch(() => null)
    const falaPronta = voz?.fala?.estado === 'pronto'
    if (!falaPronta) noticesNotify(t('chat.voice.downloadVoice'))
    const s = new SessaoDeVoz(
      {
        abreMicrofone: openMicrophone,
        dita: (wav) => api.dita(ws, wav),
        envia: async (texto) => {
          await api.envia(ws, conversaId, texto)
        },
        fala: falaPronta
          ? (texto, rapido) =>
              speech.audio(ws, { texto, voz: pref.voz, velocidade: Number(pref.velocidade), rapido })
          : null,
        toca: tocaAudio,
        aoMudar: (e) => setEstado(e === 'parada' ? null : e),
        aoNivel: (n) => nivel.current?.style.setProperty('--nivel', n.toFixed(2)),
        aoErro: (m) => noticesNotify(m, { erro: true }),
      },
      modo,
    )
    sessao.current = s
    await s.comeca()
  }

  useNotices((a) => {
    if (a.tipo !== 'mensagem' || a.conversaId !== conversaId) return
    const m = a.mensagem
    if (m.threadId || m.autorTipo !== 'agent' || !m.texto) return
    sessao.current?.recebeResposta(m.id, m.texto, m.criadoEm)
  }, estado !== null)

  const segurar = estado !== null && modo === 'segurar'
  useEvent(
    'janela',
    'keydown',
    (e) => {
      if (e.code !== 'Space' || e.repeat || ehCampo(e.target)) return
      e.preventDefault()
      sessao.current?.seguraParaFalar()
    },
    { ligado: segurar },
  )
  useEvent(
    'janela',
    'keyup',
    (e) => {
      if (e.code !== 'Space' || ehCampo(e.target)) return
      e.preventDefault()
      sessao.current?.soltaParaFalar()
    },
    { ligado: segurar },
  )

  const trocaModo = () => {
    const novo: ModoDaVoz = modo === 'segurar' ? 'maos-livres' : 'segurar'
    setModo(novo)
    if (sessao.current) sessao.current.modo = novo
  }

  if (estado === null)
    return (
      <button
        type="button"
        className="conversa-menu-linha"
        aria-label={t('chat.voice.talkTo', { nome: agente.nome })}
        onClick={comeca}
      >
        <span>{t('chat.voice.talkTo', { nome: agente.nome })}</span>
      </button>
    )

  return (
    <section className={`barra-voz estado-${estado}`} aria-label={t('chat.voice.label')}>
      <span className="barra-voz-broto">
        <Broto
          cor={agente.cor}
          agenteId={agente.id}
          tamanho={26}
          estado={estado === 'pensando' ? 'thinking' : 'idle'}
        />
      </span>
      <span className="barra-voz-nivel" ref={nivel} aria-hidden="true" />
      <span className="barra-voz-estado" aria-live="polite">
        {textoDoEstado(estado, modo, agente.nome)}
      </span>
      <button
        type="button"
        className="barra-voz-botao barra-voz-modo"
        aria-pressed={modo === 'segurar'}
        title={modo === 'segurar' ? t('chat.voice.toHandsFree') : t('chat.voice.toHold')}
        onClick={trocaModo}
      >
        {modo === 'segurar' ? t('chat.voice.holdSpace') : t('chat.voice.handsFree')}
      </button>
      {estado === 'falando' && (
        <button
          type="button"
          className="barra-voz-botao"
          aria-label={t('chat.voice.stopSpeech')}
          title={t('chat.voice.stopSpeech')}
          onClick={() => sessao.current?.calaTudo()}
        >
          <Icon nome="parar" tamanho={14} />
        </button>
      )}
      <button
        type="button"
        className="barra-voz-botao"
        aria-label={t('chat.voice.leave')}
        title={t('chat.voice.leave')}
        onClick={sai}
      >
        <Icon nome="x" tamanho={14} />
      </button>
    </section>
  )
}
