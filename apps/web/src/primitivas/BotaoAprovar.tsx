import { HOLD_MIN_MS, screenLocale, translate } from '@broto/types'
import { type KeyboardEvent, useId, useRef, useState } from 'react'
import { useEspera } from '../ganchos/espera'
import { useQuandoMuda } from '../ganchos/quandoMuda'
import { hora } from './base'
import { Icone } from './Icone'

export type EstadoAprovar = 'enviando' | 'erro' | 'decidido'

export interface QuemDecidiu {
  porVoce?: boolean | undefined
  nome?: string | undefined
  resultado?: 'approved' | 'declined' | undefined
  em?: number | undefined
}

export interface ComoAprovou {
  metodo: 'tap' | 'hold' | 'hold_keyboard'
  segurouMs?: number
}

function gerundio(verbo: string) {
  const v = verbo.trim()
  if (screenLocale() !== 'pt-BR') return `${v.replace(/e$/i, '')}ing`
  const m = /^(.*?)(ar|er|ir)$/i.exec(v)
  if (!m) return v
  const fim = m[2]?.toLowerCase()
  return `${m[1]}${fim === 'ar' ? 'ando' : fim === 'ir' ? 'indo' : 'endo'}`
}

export function textoDecidido(quem?: QuemDecidiu) {
  const quando = quem?.em ? translate('ui.approve.at', { time: hora(quem.em) }) : ''
  if (quem?.porVoce) {
    return `${quem.resultado === 'declined' ? translate('ui.approve.refusedByYou') : translate('ui.approve.approvedByYou')}${quando}`
  }
  if (quem?.nome) return `${translate('ui.approve.decidedBy', { name: quem.nome })}${quando}`
  return `${translate('ui.approve.decided')}${quando}`
}

export function BotaoAprovar({
  irreversivel,
  onAprova,
  disabled,
  pequeno,
  estado,
  decidiu,
  tipo = 'principal',
  className = '',
  children,
  atalho,
}: {
  irreversivel?: boolean | undefined
  onAprova: (como: ComoAprovou) => void
  disabled?: boolean | undefined
  pequeno?: boolean | undefined
  estado?: EstadoAprovar | undefined
  decidiu?: QuemDecidiu | undefined
  tipo?: 'principal' | 'claro'
  className?: string
  children?: string
  atalho?: string | undefined
}) {
  const rotuloBase = children ?? translate('ui.approve.label')
  const idAjuda = useId()
  const idErro = useId()
  const [segurando, setSegurando] = useState(false)
  const [dica, setDica] = useState(false)
  const [errou, setErrou] = useState(estado === 'erro')
  const inicio = useRef(0)
  const origem = useRef<'hold' | 'hold_keyboard'>('hold')
  const aprova = useRef(onAprova)
  aprova.current = onAprova
  const enviando = estado === 'enviando'
  const decidido = estado === 'decidido'
  const ocupado = enviando || decidido

  const parado = ocupado || Boolean(disabled)
  const espera = useEspera(parado)
  const para = () => {
    espera.para()
    setSegurando(false)
  }
  useQuandoMuda([parado], () => {
    if (parado) setSegurando(false)
  })
  useQuandoMuda([estado], () => setErrou(estado === 'erro'))

  const comeca = (como: 'hold' | 'hold_keyboard') => {
    if (espera.andando() || disabled || ocupado) return
    origem.current = como
    inicio.current = performance.now()
    setSegurando(true)
    setDica(false)
    setErrou(false)
    espera.agenda(() => {
      para()
      aprova.current({ metodo: origem.current, segurouMs: Math.round(performance.now() - inicio.current) })
    }, HOLD_MIN_MS)
  }
  const solta = () => {
    if (!espera.andando()) return
    para()
    setDica(true)
  }

  const tamanho = pequeno ? 14 : 16
  const verbo = rotuloBase.toLowerCase()
  const classe = `botao botao-${tipo} ${pequeno ? 'botao-p' : ''} ${className}`
  const linhaErro = errou ? (
    <span id={idErro} className="erro-texto segurar-erro" role="alert">
      {irreversivel
        ? translate('ui.approve.failedHold', { verb: verbo })
        : translate('ui.approve.failedTap', { verb: verbo })}
    </span>
  ) : null

  if (decidido) {
    const icone = decidiu?.resultado === 'approved' ? 'ok' : decidiu?.resultado === 'declined' ? 'x' : null
    return (
      <button
        type="button"
        className={`${classe} botao-decidido`}
        aria-disabled="true"
        onClick={(e) => e.preventDefault()}
      >
        {icone ? <Icone nome={icone} tamanho={tamanho} /> : null}
        <span role="status">{textoDecidido(decidiu)}</span>
      </button>
    )
  }

  const rotulos = (atual: string, todos: string[]) => (
    <span className="botao-rotulos">
      {todos.map((r) => (
        <span key={r} className={r === atual ? undefined : 'botao-rotulo-oculto'}>
          {r}
        </span>
      ))}
    </span>
  )
  const rotuloEnviando = children ? `${gerundio(children)}…` : translate('ui.approve.sending')

  if (!irreversivel) {
    const botao = (
      <button
        type="button"
        className={classe}
        disabled={disabled}
        aria-disabled={enviando || undefined}
        aria-busy={enviando || undefined}
        aria-describedby={linhaErro ? idErro : undefined}
        onClick={() => {
          if (enviando) return
          setErrou(false)
          onAprova({ metodo: 'tap' })
        }}
      >
        {atalho ? (
          <span className="tecla" aria-hidden="true">
            {atalho}
          </span>
        ) : (
          <Icone nome="ok" tamanho={tamanho} />
        )}
        {rotulos(enviando ? rotuloEnviando : rotuloBase, [rotuloBase, rotuloEnviando])}
      </button>
    )
    if (!linhaErro) return botao
    return (
      <span className="segurar-bloco">
        {botao}
        {linhaErro}
      </span>
    )
  }
  const teclado = (e: KeyboardEvent, descendo: boolean) => {
    if (e.key !== ' ' && e.key !== 'Enter') return
    e.preventDefault()
    if (descendo) {
      if (!e.repeat) comeca('hold_keyboard')
    } else solta()
  }
  const rotuloNormal = translate('ui.approve.holdTo', { verb: verbo })
  return (
    <span className="segurar-bloco">
      <button
        type="button"
        className={`${classe} botao-segurar ${segurando ? 'segurando' : ''} ${enviando ? 'enviando' : ''}`}
        disabled={disabled}
        aria-disabled={enviando || undefined}
        aria-busy={enviando || undefined}
        aria-describedby={linhaErro ? `${idAjuda} ${idErro}` : idAjuda}
        onPointerDown={(e) => {
          if (e.button === 0) comeca('hold')
        }}
        onPointerUp={solta}
        onPointerLeave={solta}
        onPointerCancel={solta}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => teclado(e, true)}
        onKeyUp={(e) => teclado(e, false)}
        onBlur={solta}
        onClick={(e) => e.preventDefault()}
      >
        <span className="segurar-barra" aria-hidden="true" />
        <Icone nome="ok" tamanho={tamanho} />
        {rotulos(enviando ? rotuloEnviando : segurando ? translate('ui.approve.holding') : rotuloNormal, [
          rotuloNormal,
          translate('ui.approve.holding'),
          rotuloEnviando,
        ])}
      </button>
      <span
        id={idAjuda}
        className={dica && !enviando && !errou ? 'segurar-dica pequeno' : 'so-leitor'}
        role="status"
      >
        {translate('ui.approve.irreversible')}
      </span>
      {linhaErro}
    </span>
  )
}
