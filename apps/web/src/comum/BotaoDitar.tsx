import { DICTATION_LIMIT_MS } from '@broto/tipos'
import { type RefObject, useRef } from 'react'
import { api } from '../cliente/api'
import { avisa } from '../primitivas/Avisos'
import { BotaoIcone } from '../primitivas/base'
import { insereDitado, paraWav } from '../primitivas/ditado'
import { relogio } from '../primitivas/gravador'
import { useDitadoAoVivo } from './ditadoAoVivo'
import { useT } from './i18n'

export async function ouve(ws: string, audio: Blob, duracaoMs: number): Promise<string> {
  return duracaoMs <= DICTATION_LIMIT_MS ? api.dita(ws, await paraWav(audio)) : ''
}

type Campo = HTMLTextAreaElement | HTMLInputElement

export function useDitadoNoCampo(o: {
  campo: RefObject<Campo | null>
  texto: string
  muda: (t: string) => void
  aoErro: (mensagem: string) => void
}) {
  const antes = useRef<{ texto: string; inicio: number; fim: number } | null>(null)
  const teclas = useRef<{ termina: () => void; cancela: () => void } | null>(null)
  const tecla = useRef((e: Event) => {
    const k = (e as KeyboardEvent).key
    if (k !== 'Enter' && k !== 'Escape') return
    e.preventDefault()
    e.stopPropagation()
    if (k === 'Enter') teclas.current?.termina()
    else teclas.current?.cancela()
  })
  const poe = (dito: string, final: boolean) => {
    const a = antes.current
    if (!a) return
    const r = insereDitado(a.texto, dito, a.inicio, a.fim)
    o.muda(r.texto)
    if (!final) return
    antes.current = null
    solta()
    requestAnimationFrame(() => {
      o.campo.current?.focus()
      o.campo.current?.setSelectionRange(r.cursor, r.cursor)
    })
  }
  function solta() {
    const el = o.campo.current
    if (!el) return
    el.readOnly = false
    el.removeEventListener('keydown', tecla.current)
  }
  const ditado = useDitadoAoVivo({
    aoMudar: (t) => poe(t, false),
    aoAcabar: (t) => poe(t, true),
    aoErro: (m) => {
      if (antes.current) {
        o.muda(antes.current.texto)
        antes.current = null
      }
      solta()
      o.aoErro(m)
    },
  })
  const cancela = () => {
    ditado.cancela()
    if (antes.current) o.muda(antes.current.texto)
    antes.current = null
    solta()
  }
  teclas.current = { termina: () => void ditado.termina(), cancela }
  return {
    ...ditado,
    ativo: ditado.estado !== 'parado',
    cancela,
    comeca: async (ws: string) => {
      const el = o.campo.current
      const fim = o.texto.length
      antes.current = {
        texto: o.texto,
        inicio: el?.selectionStart ?? fim,
        fim: el?.selectionEnd ?? fim,
      }
      if (el) {
        el.readOnly = true
        el.addEventListener('keydown', tecla.current)
      }
      await ditado.comeca(ws)
    },
  }
}

export function BotaoDitar({
  ws,
  campo,
  texto,
  muda,
}: {
  ws: string
  campo: RefObject<Campo | null>
  texto: string
  muda: (t: string) => void
}) {
  const { t } = useT()
  const d = useDitadoNoCampo({ campo, texto, muda, aoErro: (m) => avisa(m, { erro: true }) })

  if (d.estado === 'terminando')
    return (
      <span className="botao-icone" role="status" aria-label={t('common.dictation.finishing')}>
        <span className="girando pequeno" aria-hidden="true" />
      </span>
    )
  if (d.estado === 'ouvindo')
    return (
      <>
        <button
          type="button"
          className="botao botao-secundario botao-p"
          aria-label={t('common.dictation.listening', { time: relogio(d.decorrido) })}
          title={t('common.dictation.finish')}
          onClick={d.termina}
        >
          <span className="ponto-gravando" aria-hidden="true" />
          {relogio(d.decorrido)}
        </button>
        <BotaoIcone icone="x" rotulo={t('common.dictation.cancel')} onClick={d.cancela} />
      </>
    )
  return <BotaoIcone icone="mic" rotulo={t('common.dictation.dictate')} onClick={() => d.comeca(ws)} />
}
