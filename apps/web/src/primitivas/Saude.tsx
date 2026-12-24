import { translate, translatePlural } from '@broto/types'
import type { ReactNode } from 'react'
import { Botao } from './base'
import { Icone, type NomeIcone } from './Icone'

export type EstadoSaude = 'ok' | 'atencao' | 'problema'

export const ESTADO_SAUDE: Record<EstadoSaude, { texto: string; icone: NomeIcone }> = {
  ok: {
    get texto() {
      return translate('ui.health.ok')
    },
    icone: 'ok',
  },
  atencao: {
    get texto() {
      return translate('ui.health.attention')
    },
    icone: 'aviso',
  },
  problema: {
    get texto() {
      return translate('ui.health.problem')
    },
    icone: 'x',
  },
}

export type AcaoSaude = {
  rotulo: string
  aoClicar: () => void
  ocupado?: boolean
}

export function LinhaSaude({
  titulo,
  detalhe,
  estado,
  acao,
}: {
  titulo: string
  detalhe?: ReactNode
  estado: EstadoSaude
  acao?: AcaoSaude
}) {
  const info = ESTADO_SAUDE[estado]
  return (
    <li className={`saude-linha saude-${estado}`}>
      <span className="saude-estado" role="img" aria-label={info.texto}>
        <Icone nome={info.icone} tamanho={14} />
      </span>
      <span className="saude-texto">
        <span className="saude-titulo">{titulo}</span>
        {detalhe && <span className="saude-detalhe">{detalhe}</span>}
      </span>
      {acao && (
        <Botao pequeno disabled={acao.ocupado} aria-busy={acao.ocupado || undefined} onClick={acao.aoClicar}>
          {acao.rotulo}
        </Botao>
      )}
    </li>
  )
}

export function piorEstado(estados: EstadoSaude[]): EstadoSaude {
  if (estados.includes('problema')) return 'problema'
  if (estados.includes('atencao')) return 'atencao'
  return 'ok'
}

export function CartaoSaude({
  titulo,
  estados,
  children,
}: {
  titulo: string
  estados: EstadoSaude[]
  children: ReactNode
}) {
  const pior = piorEstado(estados)
  const problemas = estados.filter((e) => e !== 'ok').length
  const resumo = problemas === 0 ? ESTADO_SAUDE.ok.texto : translatePlural('ui.health.points', problemas)
  return (
    <section className={`saude-cartao saude-${pior}`} aria-label={titulo}>
      <header className="saude-cabeca">
        <h3 className="saude-cartao-titulo">{titulo}</h3>
        <span
          className={`etiqueta papel-${pior === 'ok' ? 'pronto' : pior === 'atencao' ? 'risco' : 'erro'}`}
        >
          <Icone nome={ESTADO_SAUDE[pior].icone} tamanho={12} />
          {resumo}
        </span>
      </header>
      <ul className="saude-lista">{children}</ul>
    </section>
  )
}
