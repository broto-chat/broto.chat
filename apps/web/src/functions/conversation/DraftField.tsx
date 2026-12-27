import { type ComponentProps, type Ref, useId, useImperativeHandle, useRef, useState } from 'react'
import { drafts } from '../../client/deviceDraft'
import { type ChaveRascunho, keyOf, WAIT_MS, wasWhen } from '../../client/draft'
import { useT } from '../../common/i18n'
import { useAttribute } from '../../hooks/dom'
import { useDraftSwitch, useSaveDraftOnExit } from '../../hooks/draft'
import { useEvent } from '../../hooks/event'
import { useAfter } from '../../hooks/teamPackage'
import { MessageField } from './MessageField'

export interface FieldHandle {
  receive: (conversationId: string, threadId: string | null, text: string) => boolean
}

type Props = ComponentProps<typeof MessageField> & {
  ref?: Ref<FieldHandle>
  chave: ChaveRascunho
  anuncia: (text: string) => void
}

const UNDO_MS = 5000

function putInField(el: HTMLTextAreaElement, text: string) {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(el, text)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

export function DraftField({ chave, anuncia, onSend, ref, ...resto }: Props) {
  const { t } = useT()
  const k = keyOf(chave)
  const inbox = useRef<HTMLDivElement>(null)
  const current = useRef(chave)
  current.current = chave
  const speech = useRef(anuncia)
  speech.current = anuncia
  const last = useRef('')
  const pending = useRef(false)
  const previous = useRef<ChaveRascunho | null>(null)
  const clock = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const still = useRef(false)
  const [line, setLine] = useState<string | null>(null)
  const [deleted, setDeleted] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const idLine = useId()

  const field = () => inbox.current?.querySelector('textarea') ?? null
  const put = (t: string) => {
    const el = field()
    if (!el) return
    still.current = true
    try {
      putInField(el, t)
    } finally {
      still.current = false
    }
  }
  const forget = () => {
    clearTimeout(clock.current)
    pending.current = false
  }

  useDraftSwitch(k, () => {
    clearTimeout(clock.current)
    const r = drafts.troca(pending.current ? previous.current : null, last.current, current.current)
    pending.current = false
    previous.current = current.current
    last.current = r?.texto ?? ''
    setFailed(false)
    setDeleted(null)
    setLine(r ? wasWhen(r.em, Date.now()) : null)
    if (r) {
      put(r.texto)
      speech.current(t('chat.draft.recovered'))
    }
  })

  useSaveDraftOnExit(() => {
    clearTimeout(clock.current)
    if (pending.current && previous.current) drafts.guarda(previous.current, last.current)
  })

  useAfter(() => setDeleted(null), deleted === null ? null : UNDO_MS, [deleted])

  const hasLine = failed || deleted !== null || line !== null
  useAttribute(field, 'aria-describedby', hasLine ? idLine : null, [k])

  const changed = (v: string) => {
    if (still.current || v === last.current) return
    last.current = v
    clearTimeout(clock.current)
    if (!v.trim()) {
      pending.current = false
      drafts.apaga(current.current)
      setLine(null)
      return
    }
    pending.current = true
    clock.current = setTimeout(() => {
      pending.current = false
      drafts.guarda(current.current, last.current)
    }, WAIT_MS)
  }

  const listen = (e: Event) => {
    if (e.target instanceof HTMLTextAreaElement) changed(e.target.value)
  }
  useEvent(inbox, 'input', listen)
  useEvent(inbox, 'focusout', listen)

  useImperativeHandle(ref, () => ({
    receive: (conversationId, threadId, text) => {
      const target = { ...current.current, conversa: conversationId, thread: threadId }
      if (keyOf(target) !== keyOf(current.current)) {
        if (drafts.abre(target)) return false
        drafts.guarda(target, text)
        return true
      }
      const el = field()
      if (!el || el.value.trim()) return false
      putInField(el, text)
      setDeleted(null)
      setLine(null)
      el.focus()
      return true
    },
  }))

  const schedule = resto.schedule
  const scheduled = schedule
    ? async (t: string, when: number) => {
        const c = current.current
        await schedule(t, when)
        drafts.apaga(c)
        forget()
        last.current = ''
      }
    : undefined

  const sent = async (text: string, attachments?: string[], voice?: { anexo: string; duracaoMs: number }) => {
    const c = current.current
    setFailed(false)
    try {
      await onSend(text, attachments, voice)
    } catch {
      forget()
      drafts.guarda(c, last.current || text)
      setFailed(true)
      speech.current(t('chat.draft.failed'))
      throw new Error('')
    }
    drafts.apaga(c)
    if (keyOf(c) !== keyOf(current.current)) return
    forget()
    last.current = ''
    setLine(null)
    setDeleted(null)
  }

  const remove = () => {
    const t = last.current
    forget()
    drafts.apaga(current.current)
    last.current = ''
    put('')
    setLine(null)
    setDeleted(t)
    field()?.focus()
  }
  const undo = () => {
    if (deleted === null) return
    drafts.guarda(current.current, deleted)
    last.current = deleted
    put(deleted)
    setDeleted(null)
    field()?.focus()
  }
  const retry = () =>
    inbox.current?.querySelector<HTMLButtonElement>('button.campo-enviar:not(.parar)')?.click()

  return (
    <div ref={inbox} style={{ display: 'contents' }}>
      <MessageField key={k} {...resto} onSend={sent} {...(scheduled ? { schedule: scheduled } : {})} />
      {hasLine && (
        <p id={idLine} className={`rascunho-linha ${failed ? 'falhou' : ''}`}>
          {failed ? (
            <>
              {t('chat.draft.failed')}{' '}
              <button type="button" className="link-botao" onClick={retry}>
                {t('chat.draft.retry')}
              </button>
            </>
          ) : deleted !== null ? (
            <>
              {t('chat.draft.deleted')}{' '}
              <button type="button" className="link-botao" onClick={undo}>
                {t('chat.draft.undo')}
              </button>
            </>
          ) : (
            <>
              {line}{' '}
              <button type="button" className="link-botao" onClick={remove}>
                {t('chat.draft.delete')}
              </button>
            </>
          )}
        </p>
      )}
    </div>
  )
}
