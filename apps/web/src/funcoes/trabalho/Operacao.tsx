import type { OperationPanel, QueuePriority } from '@broto/types'
import { type ReactNode, useRef, useState } from 'react'
import { api } from '../../cliente/api'
import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { type Chave, useT } from '../../comum/i18n'
import { useCarrega } from '../../ganchos/carga'
import { Broto } from '../../primitivas/Broto'
import { quando } from '../../primitivas/base'
import { Icone } from '../../primitivas/Icone'
import { AcoesDaPagina } from '../../primitivas/Pagina'
import { LacoProjeto } from './LacoProjeto'
import { PrsVerificados } from './PrsVerificados'
import { RegrasDoContrato } from './RegrasDoContrato'

const PRIORIDADE: Record<QueuePriority, Chave> = {
  conversa: 'work.operation.priority.chat',
  tarefa: 'work.operation.priority.task',
  outro: 'work.operation.priority.other',
}

const pct = (a: number, b: number) => `${b ? Math.round((a / b) * 100) : 0}%`

export function Operacao() {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const aprovacoes = useEstado((e) => e.painel?.aprovacoes) ?? []
  const [p, setP] = useState<OperationPanel | null>(null)
  const [aberto, setAberto] = useState<string | null>(null)
  const [secao, setSecao] = useState<'prs' | 'contratos' | null>(null)
  useCarrega(
    (vivo) =>
      api
        .operacao(ws)
        .then((x) => vivo() && setP(x))
        .catch(() => {}),
    [ws],
    { aCada: 5000, aviso: (a) => a.tipo === 'execucao' },
  )
  if (!p) return null
  const ocupacao = Math.min(100, Math.round((p.rodando / Math.max(1, p.capacidade)) * 100))
  const nome = (id: string) => p.agentes.find((a) => a.id === id)?.nome ?? t('work.task.agent')
  const rodando = p.agentes.filter((a) => a.trabalho?.estado === 'running')
  const esperando = p.agentes.filter((a) => a.trabalho?.estado === 'waiting')
  const livres = p.agentes.filter((a) => !a.trabalho && !a.naFila)
  const ativas = [...rodando, ...esperando].flatMap((a) => (a.trabalho ? [a.trabalho.id] : []))
  const todas = [...ativas, ...p.fila.map((f) => f.id)]
  const broto = (id: string, tamanho: number) => {
    const a = agentes.find((x) => x.id === id)
    return a ? (
      <Broto cor={a.cor} agenteId={a.id} estado={a.estado} expressao={a.expressao} tamanho={tamanho} />
    ) : null
  }
  const falhando = new Set(
    p.projetos.flatMap((r) => r.portoesQueFalham.map((x) => `${r.repositorio}/${x.nome}`)),
  ).size
  const sanfona = (chave: 'prs' | 'contratos', titulo: string, resumo: string, corpo: ReactNode) => (
    <div className="operacao-secao">
      <div className="operacao-secao-linha">
        <h2>
          <button
            type="button"
            aria-expanded={secao === chave}
            onClick={() => setSecao(secao === chave ? null : chave)}
          >
            {titulo}
          </button>
        </h2>
        <span>{resumo}</span>
        <Icone nome={secao === chave ? 'baixo' : 'direita'} tamanho={14} />
      </div>
      {secao === chave && <div className="operacao-secao-corpo">{corpo}</div>}
    </div>
  )
  return (
    <div className="secoes-coluna operacao">
      {todas.length > 0 && (
        <AcoesDaPagina>
          <SegureParaParar
            rotulo={t('work.operation.stopAll')}
            faz={() => {
              for (const id of todas) api.para(ws, id)
            }}
          />
        </AcoesDaPagina>
      )}
      <div className="operacao-resumo">
        <p>{t('work.operation.summary', { working: p.rodando, waiting: p.esperando, queued: p.naFila })}</p>
        <div>
          <span>{t('work.operation.capacity')}</span>
          <span
            className="operacao-capacidade"
            role="img"
            aria-label={t('work.operation.capacityLabel', { n: ocupacao })}
          >
            <span style={{ width: `${ocupacao}%` }} />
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
                    {a.trabalho && ` · ${quando(a.trabalho.desde)}`}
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
              const pede = aprovacoes.some((x) => x.execucaoId === a.trabalho?.id)
              return (
                <li key={a.id} className="operacao-item">
                  {broto(a.id, 32)}
                  <div>
                    <h3>{a.atividade || a.trabalho?.titulo}</h3>
                    <span>
                      {a.nome} · {t(pede ? 'work.operation.needsOk' : 'work.operation.question')}
                      {a.trabalho && ` · ${quando(a.trabalho.desde)}`}
                    </span>
                  </div>
                  <button type="button" className="secoes-botao mini" onClick={() => vai(`/w/${ws}/caixa`)}>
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
                  <span>{nome(f.agenteId)}</span>
                </div>
                <span className="operacao-chip">{t(PRIORIDADE[f.prioridade])}</span>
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
                onClick={() => vai(`/w/${ws}/a/${a.id}/visao`)}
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
          <PrsVerificados prs={p.prs} />,
        )}
        {sanfona(
          'contratos',
          t('work.operation.contractsTitle'),
          p.projetos.length
            ? t('work.operation.contractsSummary', { n: p.projetos.length, failing: falhando })
            : '',
          p.projetos.length ? (
            <ul className="operacao-projetos">
              {p.projetos.map((r) => (
                <li key={r.repositorio} className="operacao-projeto">
                  <button
                    type="button"
                    className="operacao-projeto-linha"
                    aria-expanded={aberto === r.repositorio}
                    onClick={() => setAberto(aberto === r.repositorio ? null : r.repositorio)}
                  >
                    <strong className="operacao-repo">{r.repositorio}</strong>
                    <span>
                      {t('work.operation.passed', { pct: pct(r.passaram, r.verificacoes) })}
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
                    <RegrasDoContrato projeto={r} />
                    <span className="discreto pequeno">{quando(r.ultimaEm)}</span>
                  </button>
                  {aberto === r.repositorio && (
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

function SegureParaParar({ rotulo, faz }: { rotulo: string; faz: () => void }) {
  const [segurando, setSegurando] = useState(false)
  const espera = useRef<ReturnType<typeof setTimeout>>(undefined)
  const solta = () => {
    clearTimeout(espera.current)
    setSegurando(false)
  }
  const segura = () => {
    clearTimeout(espera.current)
    setSegurando(true)
    espera.current = setTimeout(() => {
      setSegurando(false)
      faz()
    }, 1200)
  }
  const tecla = (k: string) => k === 'Enter' || k === ' '
  return (
    <button
      type="button"
      className={`operacao-parar ${segurando ? 'segurando' : ''}`}
      onPointerDown={segura}
      onPointerUp={solta}
      onPointerLeave={solta}
      onPointerCancel={solta}
      onKeyDown={(e) => tecla(e.key) && !e.repeat && segura()}
      onKeyUp={(e) => tecla(e.key) && solta()}
      onBlur={solta}
    >
      {rotulo}
    </button>
  )
}
