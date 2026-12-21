import type { Delegacao, Efeito, EventoEntrada, Passo } from '@broto/tipos'
import { useId, useState } from 'react'
import { api } from '../cliente/api'
import { useEstado } from '../cliente/store'
import { useCarrega } from '../ganchos/carga'
import { Etiqueta, hora, quando } from '../primitivas/base'
import { Icone } from '../primitivas/Icone'
import { Modal } from '../primitivas/Modal'
import { type Chave, idiomaAtual, useT } from './i18n'
import { etiquetasEmOrdem, ferramentasDoRodape, MAX_ETIQUETAS, textoDaBusca } from './tracoBusca'

const ORIGEM: Record<EventoEntrada['tipo'], Chave> = {
  mensagem: 'common.run.origin.message',
  webhook: 'common.run.origin.webhook',
  rotina: 'common.run.origin.routine',
  tarefa: 'common.run.origin.task',
  continuar: 'common.run.origin.continued',
  refazer: 'common.run.origin.redo',
}

const EFEITO: Record<Efeito['estado'], { texto: Chave; papel: 'pronto' | 'erro' | 'atencao' }> = {
  feito: { texto: 'common.run.effect.done', papel: 'pronto' },
  falhou: { texto: 'common.run.effect.failed', papel: 'erro' },
  fazendo: { texto: 'common.run.effect.uncertain', papel: 'atencao' },
}

export function DetalheExecucao({ id, fecha }: { id: string; fecha: () => void }) {
  const { t, plural } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const [d, setD] = useState<Awaited<ReturnType<typeof api.detalheExecucao>> | null>(null)
  const [erro, setErro] = useState('')
  useCarrega(() => {
    api
      .detalheExecucao(ws, id)
      .then(setD)
      .catch((x) => setErro((x as Error).message))
  }, [ws, id])
  const nome = (agenteId: string) =>
    agentes.find((a) => a.id === agenteId)?.nome ?? t('common.run.otherAgent')
  const e = d?.execucao
  const passos = e?.passos.filter((p) => !p.kit) ?? []
  const ferramentas = e ? ferramentasDoRodape(e.passos) : null
  return (
    <Modal
      titulo={e?.titulo || t('common.run.title')}
      texto={e ? `${quando(e.criadoEm)} · ${e.estado}` : ''}
      fecha={fecha}
      largura="medio"
    >
      {erro && <p className="erro-texto">{erro}</p>}
      {!d || !e ? (
        !erro && <p className="discreto">{t('common.run.loading')}</p>
      ) : (
        <div className="traco">
          <section>
            <h3>{t('common.run.why')}</h3>
            {d.origem ? (
              <p>
                <Icone nome="bot" tamanho={14} />{' '}
                {t('common.run.asked', { name: nome(d.origem.deAgenteId), request: d.origem.pedido })}
              </p>
            ) : d.eventos.length ? (
              <ul className="traco-lista">
                {d.eventos.map((ev) => (
                  <li key={ev.id}>
                    <Etiqueta papel="neutro">{t(ORIGEM[ev.tipo])}</Etiqueta>
                    <span className="traco-texto">{ev.texto}</span>
                    <span className="discreto pequeno">{hora(ev.criadoEm)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="traco-texto">{e.pedido}</p>
            )}
            {d.eventos.length > 1 && (
              <p className="discreto pequeno">{t('common.run.merged', { n: d.eventos.length })}</p>
            )}
          </section>

          <section>
            <h3>{t('common.run.did')}</h3>
            {passos.length ? (
              <ol className="traco-lista">
                {passos.map((p, i) =>
                  p.busca && p.estado === 'feito' ? (
                    <PassoBusca key={`${p.em}-${i}`} passo={p} busca={p.busca} />
                  ) : (
                    <li key={`${p.em}-${i}`}>
                      <Icone
                        nome={p.estado === 'feito' ? 'feito' : p.estado === 'falhou' ? 'falhou' : 'relogio'}
                        tamanho={14}
                        className={p.estado === 'falhou' ? 'papel-texto-erro' : ''}
                      />
                      <span className="traco-texto">{p.texto}</span>
                      <span className="discreto pequeno">{hora(p.em)}</span>
                    </li>
                  ),
                )}
              </ol>
            ) : (
              <p className="discreto">{t('common.run.noTools')}</p>
            )}
          </section>

          {d.efeitos.length > 0 && (
            <section>
              <h3>{t('common.run.outside')}</h3>
              <ul className="traco-lista">
                {d.efeitos.map((ef) => (
                  <li key={ef.id}>
                    <Etiqueta papel={EFEITO[ef.estado].papel}>{t(EFEITO[ef.estado].texto)}</Etiqueta>
                    <code className="traco-ferramenta">{ef.ferramenta}</code>
                    <span className="traco-texto discreto">{ef.resultado.slice(0, 160)}</span>
                  </li>
                ))}
              </ul>
              {d.efeitos.some((ef) => ef.estado === 'fazendo') && (
                <p className="papel-texto-atencao pequeno">{t('common.run.uncertainNote')}</p>
              )}
            </section>
          )}

          {d.delegacoes.length > 0 && (
            <section>
              <h3>{t('common.run.askedHelp')}</h3>
              <ul className="traco-lista">
                {d.delegacoes.map((x) => (
                  <li key={x.id}>
                    <Etiqueta papel="neutro">{x.estado}</Etiqueta>
                    <span className="traco-texto">
                      {nome(x.paraAgenteId)}: {x.pedido}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="traco-rodape">
            <span className="discreto pequeno">
              {(e.tokensEntrada + e.tokensSaida).toLocaleString(idiomaAtual())} {t('common.run.tokens')}
              {ferramentas && (
                <>
                  {' · '}
                  <span title={t('common.run.footerHint')}>{ferramentas}</span>
                </>
              )}
              {e.tentativas ? ` · ${plural('common.run.retries', e.tentativas)}` : ''}
            </span>
            {e.erro && <span className="erro-texto pequeno">{e.erro}</span>}
          </section>
        </div>
      )}
    </Modal>
  )
}

export function PassoBusca({ passo, busca }: { passo: Passo; busca: NonNullable<Passo['busca']> }) {
  const { t, plural } = useT()
  const [todas, setTodas] = useState(false)
  const idLista = useId()
  const { texto, resultado, vazio, variosApps } = textoDaBusca(busca)
  const ordem = etiquetasEmOrdem(busca.liberadas)
  const mostradas = todas ? ordem : ordem.slice(0, MAX_ETIQUETAS)
  const resto = ordem.length - mostradas.length
  return (
    <li>
      <Icone nome={vazio ? 'busca' : 'feito'} tamanho={14} className={vazio ? 'discreto' : ''} />
      <div className="traco-busca">
        <span className="traco-texto">
          {texto} · <span className={vazio ? 'discreto' : ''}>{resultado}</span>
        </span>
        {!vazio && (
          <ul className="traco-etiquetas" id={idLista} aria-label={t('common.run.unlockedTools')}>
            {mostradas.map((f) => (
              <li key={`${f.app}-${f.nome}`} className="traco-etiqueta">
                <code>{f.nome}</code>
                {variosApps && (
                  <>
                    {' '}
                    <span>{f.app}</span>
                  </>
                )}
              </li>
            ))}
            {resto > 0 && (
              <li>
                <button
                  type="button"
                  className="traco-mais"
                  aria-controls={idLista}
                  aria-label={plural('common.run.showMore', resto)}
                  onClick={() => setTodas(true)}
                >
                  +{resto}
                </button>
              </li>
            )}
          </ul>
        )}
      </div>
      <span className="discreto pequeno">{hora(passo.em)}</span>
    </li>
  )
}
