import { localeDaTela, SEGURAR_MIN_MS, traduz } from '@broto/tipos'
import { type KeyboardEvent, useId, useRef, useState } from 'react'
import { useEspera } from '../ganchos/espera'
import { useQuandoMuda } from '../ganchos/quandoMuda'
import { hora } from './base'
import { Icone } from './Icone'

export type EstadoAprovar = 'enviando' | 'erro' | 'decidido'

export interface QuemDecidiu {
  porVoce?: boolean | undefined
  nome?: string | undefined
  resultado?: 'aprovada' | 'recusada' | undefined
  em?: number | undefined
}

export interface ComoAprovou {
  metodo: 'toque' | 'segurar' | 'segurar_teclado'
  segurouMs?: number
}

function gerundio(verbo: string) {
  const v = verbo.trim()
  if (localeDaTela() !== 'pt-BR') return `${v.replace(/e$/i, '')}ing`
  const m = /^(.*?)(ar|er|ir)$/i.exec(v)
  if (!m) return v
  const fim = m[2]?.toLowerCase()
  return `${m[1]}${fim === 'ar' ? 'ando' : fim === 'ir' ? 'indo' : 'endo'}`
}

export function textoDecidido(quem?: QuemDecidiu) {
  const quando = quem?.em ? traduz('ui.approve.at', { time: hora(quem.em) }) : ''
  if (quem?.porVoce) {
    return `${quem.resultado === 'recusada' ? traduz('ui.approve.refusedByYou') : traduz('ui.approve.approvedByYou')}${quando}`
  }
  if (quem?.nome) return `${traduz('ui.approve.decidedBy', { name: quem.nome })}${quando}`
  return `${traduz('ui.approve.decided')}${quando}`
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
}) {
  const rotuloBase = children ?? traduz('ui.approve.label')
  const idAjuda = useId()
  const idErro = useId()
  const [segurando, setSegurando] = useState(false)
  const [dica, setDica] = useState(false)
  const [errou, setErrou] = useState(estado === 'erro')
  const inicio = useRef(0)
  const origem = useRef<'segurar' | 'segurar_teclado'>('segurar')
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

  const comeca = (como: 'segurar' | 'segurar_teclado') => {
    if (espera.andando() || disabled || ocupado) return
    origem.current = como
    inicio.current = performance.now()
    setSegurando(true)
    setDica(false)
    setErrou(false)
    espera.agenda(() => {
      para()
      aprova.current({ metodo: origem.current, segurouMs: Math.round(performance.now() - inicio.current) })
    }, SEGURAR_MIN_MS)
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
        ? traduz('ui.approve.failedHold', { verb: verbo })
        : traduz('ui.approve.failedTap', { verb: verbo })}
    </span>
  ) : null

  if (decidido) {
    const icone = decidiu?.resultado === 'aprovada' ? 'ok' : decidiu?.resultado === 'recusada' ? 'x' : null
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
  const rotuloEnviando = children ? `${gerundio(children)}…` : traduz('ui.approve.sending')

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
          onAprova({ metodo: 'toque' })
        }}
      >
        <Icone nome="ok" tamanho={tamanho} />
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
      if (!e.repeat) comeca('segurar_teclado')
    } else solta()
  }
  const rotuloNormal = traduz('ui.approve.holdTo', { verb: verbo })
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
          if (e.button === 0) comeca('segurar')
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
        {rotulos(enviando ? rotuloEnviando : segurando ? traduz('ui.approve.holding') : rotuloNormal, [
          rotuloNormal,
          traduz('ui.approve.holding'),
          rotuloEnviando,
        ])}
      </button>
      <span
        id={idAjuda}
        className={dica && !enviando && !errou ? 'segurar-dica pequeno' : 'so-leitor'}
        role="status"
      >
        {traduz('ui.approve.irreversible')}
      </span>
      {linhaErro}
    </span>
  )
}
