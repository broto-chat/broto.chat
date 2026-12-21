import type { Aprovacao } from '@broto/tipos'
import { useRef } from 'react'
import { useEstado } from '../../cliente/store'
import { t, useT } from '../../comum/i18n'
import { useFoco } from '../../ganchos/dom'
import { horaMensagem } from '../../primitivas/base'
import { Icone } from '../../primitivas/Icone'

const vistosPendentes = new Set<string>()
export const lembraPendente = (id: string) => vistosPendentes.add(id)

function tituloDe(ap: Aprovacao) {
  return ap.ferramenta === 'cofre_pedir'
    ? t('chat.approval.vaultTitle', { nome: String(ap.argumentos.nome ?? '') })
    : ap.titulo
}

export function CartaoAprovacao({ ap }: { ap: Aprovacao }) {
  const painel = useEstado((e) => e.painel)
  return (
    <VistaAprovacao
      ap={ap}
      agente={painel?.agentes.find((a) => a.id === ap.agenteId)?.nome}
      quem={painel?.membros.find((m) => m.id === ap.decididaPor)?.nome}
    />
  )
}

export function VistaAprovacao({
  ap,
  agente,
  quem: nomeQuem,
}: {
  ap: Aprovacao
  agente?: string | undefined
  quem?: string | undefined
}) {
  const { t } = useT()
  const titulo = useRef<HTMLElement>(null)
  useFoco(() => (vistosPendentes.delete(ap.id) ? titulo.current : null), [ap.id])
  if (ap.estado === 'pendente') return null
  const aprovada = ap.estado === 'aprovada'
  const quem = ap.decididaPor ? (nomeQuem ?? t('chat.approval.someone')) : null
  const quando = ap.decididaEm ? horaMensagem(ap.decididaEm) : ''
  const estado = aprovada ? t('chat.approval.approved') : t('chat.approval.declined')
  const rastro = `${quem ? t('chat.approval.traceBy', { estado, quem }) : t('chat.approval.traceByRule', { estado })}${quando ? `, ${quando}` : ''}`
  const detalhe = ap.ferramenta !== 'cofre_pedir' && Boolean(ap.resumo || ap.motivo)
  const idTitulo = `apr-t-${ap.id}`
  return (
    <section className={`cartao-aprovacao ${ap.estado}`} aria-labelledby={idTitulo}>
      <div className="cartao-aprovacao-topo">
        <span className="cartao-aprovacao-selo">
          <Icone nome={aprovada ? 'feito' : 'falhou'} tamanho={13} />
          {estado}
        </span>
        {agente && (
          <span className="discreto pequeno">{t('chat.approval.requestFrom', { nome: agente })}</span>
        )}
      </div>
      <strong id={idTitulo} ref={titulo} tabIndex={-1} className="cartao-aprovacao-titulo">
        {tituloDe(ap)}
      </strong>
      <output className="cartao-aprovacao-rastro discreto pequeno">{rastro}</output>
      {detalhe && (
        <details className="cartao-aprovacao-detalhe">
          <summary>{aprovada ? t('chat.approval.seeDone') : t('chat.approval.seeWouldDo')}</summary>
          {ap.resumo && <pre>{ap.resumo}</pre>}
          {ap.motivo && (
            <p className="discreto pequeno">{t('chat.approval.reason', { motivo: ap.motivo })}</p>
          )}
        </details>
      )}
    </section>
  )
}
