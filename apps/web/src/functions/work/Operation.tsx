import type { OperationPanel, QueuePriority } from '@broto/types'
import { type ReactNode, useRef, useState } from 'react'
import { api } from '../../client/api'
import { go } from '../../client/route'
import { useAppState } from '../../client/store'
import { type Key, useT } from '../../common/i18n'
import { useFetched } from '../../hooks/fetched'
import { Broto } from '../../primitives/Broto'
import { when } from '../../primitives/base'
import { Icon } from '../../primitives/Icon'
import { PageActions } from '../../primitives/Page'
import { Failure, Skeleton } from '../../primitives/States'
import { ContractRules } from './ContractRules'
import { operationGroups } from './operationGroups'
import { LacoProjeto } from './ProjectLoop'
import { VerifiedPrs } from './VerifiedPrs'

const PRIORITY: Record<QueuePriority, Key> = {
  conversa: 'work.operation.priority.chat',
  tarefa: 'work.operation.priority.task',
  outro: 'work.operation.priority.other',
}

const percent = (a: number, b: number) => `${b ? Math.round((a / b) * 100) : 0}%`

export function Operation() {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const agents = useAppState((e) => e.painel?.agentes) ?? []
  const approvals = useAppState((e) => e.painel?.aprovacoes) ?? []
  const [open, setOpen] = useState<string | null>(null)
  const [section, setSection] = useState<'prs' | 'contratos' | null>(null)
  const panelData = useFetched(() => api.operacao(ws), [ws], {
    aCada: 5000,
    aviso: (a) => a.tipo === 'execucao',
  })
  const p = panelData.data
  if (!p) return panelData.failed ? <Failure nivel="h3" aoTentar={panelData.retry} /> : <Skeleton />
  const occupancy = Math.min(100, Math.round((p.rodando / Math.max(1, p.capacidade)) * 100))
  const name = (id: string) => p.agentes.find((a) => a.id === id)?.nome ?? t('work.task.agent')
  const { rodando, esperando, livres } = operationGroups(p.agentes)
  const active = [...rodando, ...esperando].flatMap((a) => (a.trabalho ? [a.trabalho.id] : []))
  const all = [...active, ...p.fila.map((f) => f.id)]
  const broto = (id: string, size: number) => {
    const a = agents.find((x) => x.id === id)
    return a ? (
      <Broto cor={a.cor} agenteId={a.id} estado={a.estado} expressao={a.expressao} tamanho={size} />
    ) : null
  }
  const failing = new Set(
    p.projetos.flatMap((r) => r.portoesQueFalham.map((x) => `${r.repositorio}/${x.nome}`)),
  ).size
  const sanfona = (key: 'prs' | 'contratos', title: string, summary: string, body: ReactNode) => (
    <div className="operacao-secao">
      <div className="operacao-secao-linha">
        <h2>
          <button
            type="button"
            aria-expanded={section === key}
            onClick={() => setSection(section === key ? null : key)}
          >
            {title}
          </button>
        </h2>
        <span>{summary}</span>
        <Icon nome={section === key ? 'baixo' : 'direita'} tamanho={14} />
      </div>
      {section === key && <div className="operacao-secao-corpo">{body}</div>}
    </div>
  )
  return (
    <div className="secoes-coluna operacao">
      {all.length > 0 && (
        <PageActions>
          <HoldToStop
            rotulo={t('work.operation.stopAll')}
            faz={() => {
              for (const id of all) api.para(ws, id)
            }}
          />
        </PageActions>
      )}
      <div className="operacao-resumo">
        <p>{t('work.operation.summary', { working: p.rodando, waiting: p.esperando, queued: p.naFila })}</p>
        <div>
          <span>{t('work.operation.capacity')}</span>
          <span
            className="operacao-capacidade"
            role="img"
            aria-label={t('work.operation.capacityLabel', { n: occupancy })}
          >
            <span style={{ width: `${occupancy}%` }} />
          </span>
          <strong>{t('work.operation.capacityOf', { n: p.rodando, total: p.capacidade })}</strong>
        </div>
      </div>

      {rodando.length > 0 && (
        <section className="operacao-grupo" aria-label={t('work.operation.working')}>
          <h2>{t('work.operation.working')}</h2>
          <ul className="secoes-lista">
            {rodando.map((a) => (
              <li key={a.id} className="operacao-item">
                {broto(a.id, 32)}
                <div>
                  <h3>{a.trabalho?.titulo || a.atividade}</h3>
                  <span>
                    {a.nome}
                    {a.trabalho && ` · ${when(a.trabalho.desde)}`}
                    {a.naFila > 0 && ` · ${t('work.operation.queuedMore', { n: a.naFila })}`}
                  </span>
                </div>
                <button
                  type="button"
                  className="secoes-botao mini"
                  onClick={() => a.trabalho && api.para(ws, a.trabalho.id)}
                >
                  {t('work.operation.stop')}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {esperando.length > 0 && (
        <section className="operacao-grupo" aria-label={t('work.operation.waitingYou')}>
          <h2 className="espera">{t('work.operation.waitingYou')}</h2>
          <ul className="secoes-lista">
            {esperando.map((a) => {
              const request = approvals.some((x) => x.execucaoId === a.trabalho?.id)
              return (
                <li key={a.id} className="operacao-item">
                  {broto(a.id, 32)}
                  <div>
                    <h3>{a.atividade || a.trabalho?.titulo}</h3>
                    <span>
                      {a.nome} · {t(request ? 'work.operation.needsOk' : 'work.operation.question')}
                      {a.trabalho && ` · ${when(a.trabalho.desde)}`}
                    </span>
                  </div>
                  <button type="button" className="secoes-botao mini" onClick={() => go(`/w/${ws}/inbox`)}>
                    {t('work.operation.answer')}
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <section className="operacao-grupo" aria-label={t('work.operation.queue')}>
        <h2>{t('work.operation.queueTitle')}</h2>
        {p.fila.length ? (
          <ol className="secoes-lista">
            {p.fila.map((f, i) => (
              <li key={f.id} className="operacao-item">
                <span className="operacao-posicao" aria-hidden="true">
                  {i + 1}
                </span>
                {broto(f.agenteId, 28)}
                <div>
                  <h3>{f.titulo}</h3>
                  <span>{name(f.agenteId)}</span>
                </div>
                <span className="operacao-chip">{t(PRIORITY[f.prioridade])}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="operacao-nada">{t('work.operation.queueEmpty')}</p>
        )}
      </section>

      {livres.length > 0 && (
        <section className="operacao-grupo" aria-label={t('work.operation.free')}>
          <h2>{t('work.operation.free')}</h2>
          <div className="operacao-livres">
            {livres.map((a) => (
              <button
                key={a.id}
                type="button"
                className={a.estado === 'sleeping' ? 'dorme' : ''}
                onClick={() => go(`/w/${ws}/a/${a.id}/overview`)}
              >
                {broto(a.id, 22)}
                <span>{a.nome}</span>
                {a.estado === 'sleeping' && <small>{t('work.operation.sleeping')}</small>}
              </button>
            ))}
          </div>
        </section>
      )}

      <div className="operacao-rodape">
        <div className="operacao-secao">
          <div className="operacao-secao-linha parada">
            <h2>{t('work.operation.last24')}</h2>
            <span>
              {t('work.operation.runs', { n: p.dia.prontas + p.dia.falhas + p.dia.paradas })}
              {p.dia.falhas ? `, ${t('work.operation.failed', { n: p.dia.falhas })}` : ''}
              {p.dia.minutosMedio !== null
                ? `, ${t('work.operation.average', { n: p.dia.minutosMedio })}`
                : ''}
            </span>
          </div>
        </div>
        {sanfona(
          'prs',
          t('work.operation.prsTitle'),
          t('work.operation.prsCount', { n: p.prs.length }),
          <VerifiedPrs prs={p.prs} />,
        )}
        {sanfona(
          'contratos',
          t('work.operation.contractsTitle'),
          p.projetos.length
            ? t('work.operation.contractsSummary', { n: p.projetos.length, failing: failing })
            : '',
          p.projetos.length ? (
            <ul className="operacao-projetos">
              {p.projetos.map((r) => (
                <li key={r.repositorio} className="operacao-projeto">
                  <button
                    type="button"
                    className="operacao-projeto-linha"
                    aria-expanded={open === r.repositorio}
                    onClick={() => setOpen(open === r.repositorio ? null : r.repositorio)}
                  >
                    <strong className="operacao-repo">{r.repositorio}</strong>
                    <span>
                      {t('work.operation.passed', { pct: percent(r.passaram, r.verificacoes) })}
                      <span className="discreto">
                        {' '}
                        · {t('work.operation.verifications', { n: r.verificacoes })}
                      </span>
                    </span>
                    <span className="discreto pequeno">
                      {r.portoesQueFalham.length
                        ? t('work.operation.mostFailing', {
                            list: r.portoesQueFalham.map((x) => `${x.nome} (${x.vezes})`).join(', '),
                          })
                        : t('work.operation.nothingFailing')}
                    </span>
                    <ContractRules projeto={r} />
                    <span className="discreto pequeno">{when(r.ultimaEm)}</span>
                  </button>
                  {open === r.repositorio && (
                    <LacoProjeto
                      ws={ws}
                      repositorio={r.repositorio}
                      prs={p.prs.filter((x) => x.repositorio === r.repositorio)}
                    />
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="operacao-nada">{t('work.operation.noContracts')}</p>
          ),
        )}
      </div>
    </div>
  )
}

function HoldToStop({ rotulo, faz }: { rotulo: string; faz: () => void }) {
  const [holding, setHolding] = useState(false)
  const wait = useRef<ReturnType<typeof setTimeout>>(undefined)
  const drop = () => {
    clearTimeout(wait.current)
    setHolding(false)
  }
  const safe = () => {
    clearTimeout(wait.current)
    setHolding(true)
    wait.current = setTimeout(() => {
      setHolding(false)
      faz()
    }, 1200)
  }
  const key = (k: string) => k === 'Enter' || k === ' '
  return (
    <button
      type="button"
      className={`operacao-parar ${holding ? 'segurando' : ''}`}
      onPointerDown={safe}
      onPointerUp={drop}
      onPointerLeave={drop}
      onPointerCancel={drop}
      onKeyDown={(e) => key(e.key) && !e.repeat && safe()}
      onKeyUp={(e) => key(e.key) && drop()}
      onBlur={drop}
    >
      {rotulo}
    </button>
  )
}
