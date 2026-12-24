import type { InboxItem } from '@broto/types'
import { useState } from 'react'
import { api } from '../cliente/api'
import { vai } from '../cliente/rota'
import { recarregaCaixa, useEstado } from '../cliente/store'
import { Botao } from '../primitivas/base'
import { faltaPara } from '../primitivas/faltaPara'
import { useT } from './i18n'

export function AcaoNaCaixa({ acao }: { acao: NonNullable<InboxItem['acao']> }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const [marcadas, setMarcadas] = useState<number[]>([])
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const faz = async (f: () => Promise<unknown>) => {
    setOcupado(true)
    setErro('')
    try {
      await f()
      recarregaCaixa()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }
  const responde = (i: number) =>
    acao.tipo === 'escolhas'
      ? faz(() => api.escolhe(ws, acao.mensagemId, i))
      : acao.multipla
        ? setMarcadas((m) => (m.includes(i) ? m.filter((x) => x !== i) : [...m, i]))
        : faz(() => api.vota(ws, acao.mensagemId, [i]))
  return (
    <div className="caixa-acao">
      <div className="caixa-opcoes">
        {acao.opcoes.map((o, i) => (
          <button
            key={o}
            type="button"
            className={`pilula caixa-opcao ${marcadas.includes(i) ? 'sel' : ''}`}
            aria-pressed={acao.tipo === 'enquete' && acao.multipla ? marcadas.includes(i) : undefined}
            disabled={ocupado}
            onClick={() => responde(i)}
          >
            {acao.tipo === 'escolhas' && <span className="escolha-numero">{i + 1}</span>}
            {o}
          </button>
        ))}
        {acao.tipo === 'enquete' && acao.multipla && (
          <Botao
            pequeno
            tipo="principal"
            disabled={ocupado || !marcadas.length}
            onClick={() => faz(() => api.vota(ws, acao.mensagemId, marcadas))}
          >
            {t('common.inboxAction.vote')}
          </Botao>
        )}
      </div>
      {acao.tipo === 'enquete' && (
        <span className="discreto pequeno">
          {t('common.inboxAction.closesIn', { time: faltaPara(acao.fechaEm) })}
        </span>
      )}
      {erro && (
        <span className="erro-texto pequeno" role="alert">
          {erro}
        </span>
      )}
    </div>
  )
}

export function PerguntasDeOutroLugar({ agenteId, conversaId }: { agenteId: string; conversaId: string }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const itens = (useEstado((e) => e.caixa?.itens) ?? []).filter(
    (i) =>
      i.pendente &&
      i.acao &&
      i.agenteId === agenteId &&
      !(i.alvo.tela === 'conversa' && i.alvo.conversaId === conversaId),
  )
  if (!itens.length) return null
  return (
    <section className="precisa-fora" aria-label={t('common.inboxAction.elsewhere')}>
      {itens.map((i) => (
        <div key={i.chave} className="caixa-fora">
          <header className="precisa-topo">
            <span className="precisa-ponto" />
            <strong>{t('chat.needs.label')}</strong>
            <span>
              {i.autor}{' '}
              {i.onde ? t('common.inboxAction.waitsIn', { where: i.onde }) : t('common.inboxAction.waits')}
            </span>
          </header>
          <h2 className="precisa-titulo">{i.titulo}</h2>
          {i.acao && <AcaoNaCaixa acao={i.acao} />}
          {i.alvo.tela === 'conversa' && (
            <button
              type="button"
              className="link-botao pequeno"
              onClick={() => {
                const a = i.alvo
                if (a.tela === 'conversa')
                  vai(`/w/${ws}/c/${a.conversaId}${a.threadId ? `/t/${a.threadId}` : ''}`)
              }}
            >
              {t('common.inboxAction.openWhere')}
            </button>
          )}
        </div>
      ))}
    </section>
  )
}
