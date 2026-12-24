import type { InboxItem } from '@broto/types'
import { useState } from 'react'
import type { ItemResumo, ResumoDeVolta as Resumo } from '../../cliente/api'
import { type Chave as ChaveI18n, t, useT } from '../../comum/i18n'
import { quando } from '../../primitivas/base'
import { Icone, type NomeIcone } from '../../primitivas/Icone'

const POR_GRUPO = 3

const GRUPOS = [
  { chave: 'esperando', rotulo: 'chat.away.waiting', icone: 'relogio' },
  { chave: 'falhou', rotulo: 'chat.away.failed', icone: 'falhou' },
  { chave: 'feito', rotulo: 'chat.away.done', icone: 'feito' },
] as const satisfies readonly { chave: string; rotulo: ChaveI18n; icone: NomeIcone }[]

type Chave = (typeof GRUPOS)[number]['chave']

export function separa(resumo: Resumo) {
  const esperando = resumo.grupos.esperando
  const aprovacoes = esperando.filter((i) => i.tipo === 'aprovacao').length
  const lista: Record<Chave, ItemResumo[]> = {
    esperando: esperando.filter((i) => i.tipo !== 'aprovacao'),
    falhou: resumo.grupos.falhou,
    feito: resumo.grupos.feito,
  }
  return { lista, aprovacoes }
}

export function rotuloCaixa(lista: Record<Chave, ItemResumo[]>, feitoAberto: boolean) {
  if (!feitoAberto && lista.feito.length > 0) return t('chat.away.seeAll')
  const sobra = GRUPOS.reduce((n, g) => n + Math.max(0, lista[g.chave].length - POR_GRUPO), 0)
  return sobra > 0 ? t('chat.away.more', { n: sobra }) : t('chat.away.seeAll')
}

export function anuncio(resumo: Resumo) {
  const n = resumo.total
  const esp = resumo.grupos.esperando.length
  const base = t(n === 1 ? 'chat.away.announce.one' : 'chat.away.announce.other', { n })
  return `${base}${esp ? t('chat.away.announceWaiting', { n: esp }) : ''}`
}

export function dispositivo(guarda: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
  const atual = guarda.getItem('broto:dispositivo')
  if (atual && /^[\w-]{8,64}$/.test(atual)) return atual
  const novo = crypto.randomUUID()
  guarda.setItem('broto:dispositivo', novo)
  return novo
}

export function tempoFora(ms: number) {
  const min = Math.max(1, Math.round(ms / 60_000))
  if (min < 60) return `${min} min`
  const h = Math.round(min / 60)
  if (h < 48) return `${h} h`
  const dias = Math.round(h / 24)
  return t(dias === 1 ? 'chat.away.days.one' : 'chat.away.days.other', { n: dias })
}

export function ResumoDeVoltaVista({
  resumo,
  aoAbrir,
  aoVerCaixa,
  aoDispensar,
}: {
  resumo: Resumo
  aoAbrir: (i: ItemResumo) => void
  aoVerCaixa: () => void
  aoDispensar: () => void
}) {
  const { t, plural } = useT()
  const [aberto, setAberto] = useState(true)
  const [feitoAberto, setFeitoAberto] = useState(false)
  if (!resumo.mostrar || resumo.total === 0) return null
  const { lista, aprovacoes } = separa(resumo)
  return (
    <section
      className={`pilha-cartao resumo-volta${aprovacoes > 0 ? ' com-pedido' : ''}`}
      aria-label={t('chat.away.title')}
    >
      <p className="so-leitor" role="status" aria-live="polite">
        {anuncio(resumo)}
      </p>
      <div className="resumo-volta-topo">
        <button
          type="button"
          className="pilha-topo"
          aria-expanded={aberto}
          onClick={() => setAberto((v) => !v)}
        >
          <Icone nome="historico" tamanho={14} />
          <strong>{t('chat.away.title')}</strong>
          <span className="discreto pequeno">
            {tempoFora(resumo.fora)} · {plural('chat.away.news', resumo.total)}
          </span>
          <span className="espaco" />
          <Icone nome={aberto ? 'baixo' : 'cima'} tamanho={14} />
        </button>
        <button
          type="button"
          className="botao-icone"
          aria-label={t('chat.away.dismissLabel')}
          title={t('chat.away.dismiss')}
          onClick={aoDispensar}
        >
          <Icone nome="x" tamanho={14} />
        </button>
      </div>
      {aberto && (
        <>
          {GRUPOS.map((g) => {
            const itens = lista[g.chave]
            const abaixo = g.chave === 'esperando' ? aprovacoes : 0
            const conta = itens.length + abaixo
            if (!conta) return null
            const recolhe = g.chave === 'feito'
            const mostra = !recolhe || feitoAberto
            const rotulo = (
              <>
                <Icone nome={g.icone} tamanho={13} className={`resumo-volta-icone ${g.chave}`} />
                <strong>{t(g.rotulo)}</strong>
                <span className="discreto pequeno">
                  {conta}
                  {abaixo > 0 &&
                    (itens.length
                      ? ` · ${t('chat.away.inRequests', { n: abaixo })}`
                      : ` · ${t('chat.away.inRequestsOnly')}`)}
                </span>
              </>
            )
            return (
              <div key={g.chave}>
                {recolhe ? (
                  <button
                    type="button"
                    className="pilha-linha resumo-volta-grupo"
                    aria-expanded={feitoAberto}
                    onClick={() => setFeitoAberto((v) => !v)}
                  >
                    {rotulo}
                    <span className="espaco" />
                    <Icone nome={feitoAberto ? 'baixo' : 'cima'} tamanho={13} />
                  </button>
                ) : (
                  <p className="pilha-linha">{rotulo}</p>
                )}
                {mostra && itens.length > 0 && (
                  <ul className="resumo-volta-itens">
                    {itens.slice(0, POR_GRUPO).map((i) => (
                      <li key={i.chave}>
                        <button
                          type="button"
                          className="pilha-linha resumo-volta-item"
                          onClick={() => aoAbrir(i)}
                        >
                          <span className="pilha-texto">{i.titulo}</span>
                          <span className="discreto pequeno">
                            {i.autor} · {quando(i.em)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )
          })}
          <p className="pilha-linha">
            <button type="button" className="link-botao pequeno" onClick={aoVerCaixa}>
              {rotuloCaixa(lista, feitoAberto)}
            </button>
          </p>
        </>
      )}
    </section>
  )
}

export const destinoDe = (ws: string, alvo: InboxItem['alvo'] | undefined) => {
  if (!alvo || alvo.tela === 'aprovar') return `/w/${ws}`
  if (alvo.tela === 'conversa')
    return `/w/${ws}/c/${alvo.conversaId}${alvo.threadId ? `/t/${alvo.threadId}` : ''}`
  if (alvo.tela === 'tarefa') return `/w/${ws}/trabalho`
  if (alvo.tela === 'entrega') return `/w/${ws}/biblioteca/arquivos`
  if (alvo.tela === 'servidor') return `/w/${ws}/ajustes/servidor`
  if (alvo.tela === 'operacao') return `/w/${ws}/trabalho/operacao`
  return `/w/${ws}/biblioteca/wiki/${alvo.paginaId}`
}
