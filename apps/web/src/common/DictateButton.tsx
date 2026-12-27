import { DICTATION_LIMIT_MS } from '@broto/types'
import { type RefObject, useRef } from 'react'
import { api } from '../client/api'
import { IconButton } from '../primitives/base'
import { insertDictation, toWav } from '../primitives/dictation'
import { noticesNotify } from '../primitives/Notices'
import { clock } from '../primitives/recorder'
import { useT } from './i18n'
import { useLiveDictation } from './liveDictation'

export async function listen(ws: string, audio: Blob, durationMs: number): Promise<string> {
  return durationMs <= DICTATION_LIMIT_MS ? api.dita(ws, await toWav(audio)) : ''
}

type Field = HTMLTextAreaElement | HTMLInputElement

export function useFieldDictation(o: {
  campo: RefObject<Field | null>
  texto: string
  muda: (t: string) => void
  aoErro: (message: string) => void
}) {
  const before = useRef<{ texto: string; inicio: number; fim: number } | null>(null)
  const keys = useRef<{ termina: () => void; cancela: () => void } | null>(null)
  const key = useRef((e: Event) => {
    const k = (e as KeyboardEvent).key
    if (k !== 'Enter' && k !== 'Escape') return
    e.preventDefault()
    e.stopPropagation()
    if (k === 'Enter') keys.current?.termina()
    else keys.current?.cancela()
  })
  const put = (spoken: string, final: boolean) => {
    const a = before.current
    if (!a) return
    const r = insertDictation(a.texto, spoken, a.inicio, a.fim)
    o.muda(r.texto)
    if (!final) return
    before.current = null
    drop()
    requestAnimationFrame(() => {
      o.campo.current?.focus()
      o.campo.current?.setSelectionRange(r.cursor, r.cursor)
    })
  }
  function drop() {
    const el = o.campo.current
    if (!el) return
    el.readOnly = false
    el.removeEventListener('keydown', key.current)
  }
  const dictation = useLiveDictation({
    aoMudar: (t) => put(t, false),
    aoAcabar: (t) => put(t, true),
    aoErro: (m) => {
      if (before.current) {
        o.muda(before.current.texto)
        before.current = null
      }
      drop()
      o.aoErro(m)
    },
  })
  const cancel = () => {
    dictation.cancela()
    if (before.current) o.muda(before.current.texto)
    before.current = null
    drop()
  }
  keys.current = { termina: () => void dictation.termina(), cancela: cancel }
  return {
    ...dictation,
    ativo: dictation.estado !== 'parado',
    cancela: cancel,
    comeca: async (ws: string) => {
      const el = o.campo.current
      const end = o.texto.length
      before.current = {
        texto: o.texto,
        inicio: el?.selectionStart ?? end,
        fim: el?.selectionEnd ?? end,
      }
      if (el) {
        el.readOnly = true
        el.addEventListener('keydown', key.current)
      }
      await dictation.comeca(ws)
    },
  }
}

export function DictateButton({
  ws,
  field,
  text,
  onChange,
}: {
  ws: string
  field: RefObject<Field | null>
  text: string
  onChange: (t: string) => void
}) {
  const { t } = useT()
  const d = useFieldDictation({
    campo: field,
    texto: text,
    muda: onChange,
    aoErro: (m) => noticesNotify(m, { erro: true }),
  })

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
          aria-label={t('common.dictation.listening', { time: clock(d.decorrido) })}
          title={t('common.dictation.finish')}
          onClick={d.termina}
        >
          <span className="ponto-gravando" aria-hidden="true" />
          {clock(d.decorrido)}
        </button>
        <IconButton icone="x" rotulo={t('common.dictation.cancel')} onClick={d.cancela} />
      </>
    )
  return <IconButton icone="mic" rotulo={t('common.dictation.dictate')} onClick={() => d.comeca(ws)} />
}
