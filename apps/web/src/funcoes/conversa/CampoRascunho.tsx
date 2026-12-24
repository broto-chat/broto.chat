import { type ComponentProps, useId, useRef, useState } from 'react'
import { drafts } from '../../cliente/deviceDraft'
import { type ChaveRascunho, keyOf, WAIT_MS, wasWhen } from '../../cliente/draft'
import { useT } from '../../comum/i18n'
import { useAtributo } from '../../ganchos/dom'
import { useEvento } from '../../ganchos/evento'
import { useGuardaRascunhoAoSair, useTrocaDeRascunho } from '../../ganchos/rascunho'
import { useDepois } from '../../ganchos/tempo'
import { CampoMensagem } from './CampoMensagem'

type Props = ComponentProps<typeof CampoMensagem> & {
  chave: ChaveRascunho
  anuncia: (texto: string) => void
}

const DESFAZER_MS = 5000

function poeNoCampo(el: HTMLTextAreaElement, texto: string) {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(el, texto)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

export function CampoRascunho({ chave, anuncia, envia, ...resto }: Props) {
  const { t } = useT()
  const k = keyOf(chave)
  const caixa = useRef<HTMLDivElement>(null)
  const atual = useRef(chave)
  atual.current = chave
  const fala = useRef(anuncia)
  fala.current = anuncia
  const ultimo = useRef('')
  const pendente = useRef(false)
  const anterior = useRef<ChaveRascunho | null>(null)
  const relogio = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const quieto = useRef(false)
  const [linha, setLinha] = useState<string | null>(null)
  const [apagado, setApagado] = useState<string | null>(null)
  const [falhou, setFalhou] = useState(false)
  const idLinha = useId()

  const campo = () => caixa.current?.querySelector('textarea') ?? null
  const poe = (t: string) => {
    const el = campo()
    if (!el) return
    quieto.current = true
    try {
      poeNoCampo(el, t)
    } finally {
      quieto.current = false
    }
  }
  const esquece = () => {
    clearTimeout(relogio.current)
    pendente.current = false
  }

  useTrocaDeRascunho(k, () => {
    clearTimeout(relogio.current)
    const r = drafts.troca(pendente.current ? anterior.current : null, ultimo.current, atual.current)
    pendente.current = false
    anterior.current = atual.current
    ultimo.current = r?.texto ?? ''
    setFalhou(false)
    setApagado(null)
    setLinha(r ? wasWhen(r.em, Date.now()) : null)
    if (r) {
      poe(r.texto)
      fala.current(t('chat.draft.recovered'))
    }
  })

  useGuardaRascunhoAoSair(() => {
    clearTimeout(relogio.current)
    if (pendente.current && anterior.current) drafts.guarda(anterior.current, ultimo.current)
  })

  useDepois(() => setApagado(null), apagado === null ? null : DESFAZER_MS, [apagado])

  const temLinha = falhou || apagado !== null || linha !== null
  useAtributo(campo, 'aria-describedby', temLinha ? idLinha : null, [k])

  const mudou = (v: string) => {
    if (quieto.current || v === ultimo.current) return
    ultimo.current = v
    clearTimeout(relogio.current)
    if (!v.trim()) {
      pendente.current = false
      drafts.apaga(atual.current)
      setLinha(null)
      return
    }
    pendente.current = true
    relogio.current = setTimeout(() => {
      pendente.current = false
      drafts.guarda(atual.current, ultimo.current)
    }, WAIT_MS)
  }

  const ouve = (e: Event) => {
    if (e.target instanceof HTMLTextAreaElement) mudou(e.target.value)
  }
  useEvento(caixa, 'input', ouve)
  useEvento(caixa, 'focusout', ouve)

  const agenda = resto.agenda
  const agendou = agenda
    ? async (t: string, quando: number) => {
        const c = atual.current
        await agenda(t, quando)
        drafts.apaga(c)
        esquece()
        ultimo.current = ''
      }
    : undefined

  const mandou = async (texto: string, anexos?: string[], voz?: { anexo: string; duracaoMs: number }) => {
    const c = atual.current
    setFalhou(false)
    try {
      await envia(texto, anexos, voz)
    } catch {
      esquece()
      drafts.guarda(c, ultimo.current || texto)
      setFalhou(true)
      fala.current(t('chat.draft.failed'))
      throw new Error('')
    }
    drafts.apaga(c)
    if (keyOf(c) !== keyOf(atual.current)) return
    esquece()
    ultimo.current = ''
    setLinha(null)
    setApagado(null)
  }

  const apaga = () => {
    const t = ultimo.current
    esquece()
    drafts.apaga(atual.current)
    ultimo.current = ''
    poe('')
    setLinha(null)
    setApagado(t)
    campo()?.focus()
  }
  const desfaz = () => {
    if (apagado === null) return
    drafts.guarda(atual.current, apagado)
    ultimo.current = apagado
    poe(apagado)
    setApagado(null)
    campo()?.focus()
  }
  const tentaDeNovo = () =>
    caixa.current?.querySelector<HTMLButtonElement>('button.campo-enviar:not(.parar)')?.click()

  return (
    <div ref={caixa} style={{ display: 'contents' }}>
      <CampoMensagem key={k} {...resto} envia={mandou} {...(agendou ? { agenda: agendou } : {})} />
      {temLinha && (
        <p id={idLinha} className={`rascunho-linha ${falhou ? 'falhou' : ''}`}>
          {falhou ? (
            <>
              {t('chat.draft.failed')}{' '}
              <button type="button" className="link-botao" onClick={tentaDeNovo}>
                {t('chat.draft.retry')}
              </button>
            </>
          ) : apagado !== null ? (
            <>
              {t('chat.draft.deleted')}{' '}
              <button type="button" className="link-botao" onClick={desfaz}>
                {t('chat.draft.undo')}
              </button>
            </>
          ) : (
            <>
              {linha}{' '}
              <button type="button" className="link-botao" onClick={apaga}>
                {t('chat.draft.delete')}
              </button>
            </>
          )}
        </p>
      )}
    </div>
  )
}
