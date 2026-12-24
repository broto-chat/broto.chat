import type { Delegation, Effect, InputEventRecord, Step } from '@broto/types'
import { useId, useState } from 'react'
import { api } from '../cliente/api'
import { useEstado } from '../cliente/store'
import { useCarrega } from '../ganchos/carga'
import { Etiqueta, hora, quando } from '../primitivas/base'
import { Icone } from '../primitivas/Icone'
import { Modal } from '../primitivas/Modal'
import { currentLanguage, type Key, useT } from './i18n'
import { footerTools, MAX_LABELS, orderLabels, searchText } from './searchTrace'

const ORIGIN: Record<InputEventRecord['tipo'], Key> = {
  message: 'common.run.origin.message',
  webhook: 'common.run.origin.webhook',
  routine: 'common.run.origin.routine',
  task: 'common.run.origin.task',
  continue: 'common.run.origin.continued',
  redo: 'common.run.origin.redo',
}

const EFFECT: Record<Effect['estado'], { texto: Key; papel: 'pronto' | 'erro' | 'atencao' }> = {
  done: { texto: 'common.run.effect.done', papel: 'pronto' },
  failed: { texto: 'common.run.effect.failed', papel: 'erro' },
  doing: { texto: 'common.run.effect.uncertain', papel: 'atencao' },
}

export function RunDetail({ id, fecha }: { id: string; fecha: () => void }) {
  const { t, plural } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agents = useEstado((e) => e.painel?.agentes) ?? []
  const [d, setD] = useState<Awaited<ReturnType<typeof api.detalheExecucao>> | null>(null)
  const [error, setError] = useState('')
  useCarrega(() => {
    api
      .detalheExecucao(ws, id)
      .then(setD)
      .catch((x) => setError((x as Error).message))
  }, [ws, id])
  const nome = (agentId: string) => agents.find((a) => a.id === agentId)?.nome ?? t('common.run.otherAgent')
  const e = d?.execucao
  const steps = e?.passos.filter((p) => !p.kit) ?? []
  const tools = e ? footerTools(e.passos) : null
  return (
    <Modal
      titulo={e?.titulo || t('common.run.title')}
      texto={e ? `${quando(e.criadoEm)} · ${e.estado}` : ''}
      fecha={fecha}
      largura="medio"
    >
      {error && <p className="erro-texto">{error}</p>}
      {!d || !e ? (
        !error && <p className="discreto">{t('common.run.loading')}</p>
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
                    <Etiqueta papel="neutro">{t(ORIGIN[ev.tipo])}</Etiqueta>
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
            {steps.length ? (
              <ol className="traco-lista">
                {steps.map((p, i) =>
                  p.busca && p.estado === 'feito' ? (
                    <SearchStep key={`${p.em}-${i}`} passo={p} busca={p.busca} />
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
                    <Etiqueta papel={EFFECT[ef.estado].papel}>{t(EFFECT[ef.estado].texto)}</Etiqueta>
                    <code className="traco-ferramenta">{ef.ferramenta}</code>
                    <span className="traco-texto discreto">{ef.resultado.slice(0, 160)}</span>
                  </li>
                ))}
              </ul>
              {d.efeitos.some((ef) => ef.estado === 'doing') && (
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
              {(e.tokensEntrada + e.tokensSaida).toLocaleString(currentLanguage())} {t('common.run.tokens')}
              {tools && (
                <>
                  {' · '}
                  <span title={t('common.run.footerHint')}>{tools}</span>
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

export function SearchStep({ passo, busca }: { passo: Step; busca: NonNullable<Step['busca']> }) {
  const { t, plural } = useT()
  const [all, setAll] = useState(false)
  const idList = useId()
  const { texto, resultado, vazio, variosApps } = searchText(busca)
  const order = orderLabels(busca.liberadas)
  const shown = all ? order : order.slice(0, MAX_LABELS)
  const rest = order.length - shown.length
  return (
    <li>
      <Icone nome={vazio ? 'busca' : 'feito'} tamanho={14} className={vazio ? 'discreto' : ''} />
      <div className="traco-busca">
        <span className="traco-texto">
          {texto} · <span className={vazio ? 'discreto' : ''}>{resultado}</span>
        </span>
        {!vazio && (
          <ul className="traco-etiquetas" id={idList} aria-label={t('common.run.unlockedTools')}>
            {shown.map((f) => (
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
            {rest > 0 && (
              <li>
                <button
                  type="button"
                  className="traco-mais"
                  aria-controls={idList}
                  aria-label={plural('common.run.showMore', rest)}
                  onClick={() => setAll(true)}
                >
                  +{rest}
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
