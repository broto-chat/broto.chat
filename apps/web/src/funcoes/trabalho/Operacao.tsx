import type { PainelOperacao, PrioridadeFila } from '@broto/tipos'
import { useState } from 'react'
import { api } from '../../cliente/api'
import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { type Chave, useT } from '../../comum/i18n'
import { useCarrega } from '../../ganchos/carga'
import { Broto } from '../../primitivas/Broto'
import { Etiqueta, quando } from '../../primitivas/base'
import { LacoProjeto } from './LacoProjeto'
import { PrsVerificados } from './PrsVerificados'
import { RegrasDoContrato } from './RegrasDoContrato'

const PRIORIDADE: Record<PrioridadeFila, Chave> = {
  conversa: 'work.operation.priority.chat',
  tarefa: 'work.operation.priority.task',
  outro: 'work.operation.priority.other',
}

const ESTADO_DO_TRABALHO: Record<string, { rotulo: Chave; papel: 'ao-vivo' | 'atencao' | 'neutro' }> = {
  rodando: { rotulo: 'work.operation.state.running', papel: 'ao-vivo' },
  esperando: { rotulo: 'work.operation.state.waiting', papel: 'atencao' },
  na_fila: { rotulo: 'work.operation.state.queued', papel: 'neutro' },
}

const pct = (a: number, b: number) => `${b ? Math.round((a / b) * 100) : 0}%`

export function Operacao() {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const [p, setP] = useState<PainelOperacao | null>(null)
  const [aberto, setAberto] = useState<string | null>(null)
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
  return (
    <div className="operacao">
      <div className="grade-numeros quatro">
        <div className="cartao">
          <p className="numero-grande">
            {p.rodando}
            <span className="discreto pequeno">{t('work.operation.ofCapacity', { n: p.capacidade })}</span>
          </p>
          <p className="discreto">{t('work.operation.workingNow')}</p>
          <div
            className="operacao-barra"
            role="img"
            aria-label={t('work.operation.capacityLabel', { n: ocupacao })}
          >
            <span style={{ width: `${ocupacao}%` }} />
          </div>
        </div>
        <div className="cartao">
          <p className="numero-grande">{p.naFila}</p>
          <p className="discreto">{t('work.operation.inQueue')}</p>
        </div>
        <div className="cartao">
          <p className="numero-grande">{p.esperando}</p>
          <p className="discreto">{t('work.operation.waitingSomeone')}</p>
        </div>
        <div className="cartao">
          <p className="numero-grande">{p.dia.prontas}</p>
          <p className="discreto">
            {t('work.operation.done24')}
            {p.dia.falhas ? ` · ${t('work.operation.failed', { n: p.dia.falhas })}` : ''}
            {p.dia.minutosMedio !== null
              ? ` · ${t('work.operation.average', { n: p.dia.minutosMedio })}`
              : ''}
          </p>
        </div>
      </div>

      <section className="cartao" aria-label={t('work.operation.agents')}>
        <h3 className="pequeno discreto">{t('work.operation.agents')}</h3>
        <ul className="operacao-agentes">
          {p.agentes.map((a) => {
            const e = a.trabalho ? ESTADO_DO_TRABALHO[a.trabalho.estado] : null
            return (
              <li key={a.id}>
                <button type="button" onClick={() => vai(`/w/${ws}/a/${a.id}/visao`)}>
                  <Broto cor={a.cor} agenteId={a.id} tamanho={28} />
                  <span className="operacao-quem">
                    <strong>{a.nome}</strong>
                    <span className="discreto pequeno">
                      {a.trabalho ? a.trabalho.titulo || a.atividade : t('work.operation.free')}
                    </span>
                  </span>
                  {e && <Etiqueta papel={e.papel}>{t(e.rotulo)}</Etiqueta>}
                  {a.naFila > 0 && (
                    <span className="discreto pequeno">
                      {t('work.operation.queuedMore', { n: a.naFila })}
                    </span>
                  )}
                  {a.trabalho && <span className="discreto pequeno">{quando(a.trabalho.desde)}</span>}
                </button>
              </li>
            )
          })}
        </ul>
      </section>

      <section className="cartao" aria-label={t('work.operation.queue')}>
        <h3 className="pequeno discreto">{t('work.operation.queueTitle')}</h3>
        {p.fila.length ? (
          <ol className="operacao-fila">
            {p.fila.map((f) => (
              <li key={f.id}>
                <strong>{nome(f.agenteId)}</strong>
                <span className="operacao-titulo">{f.titulo}</span>
                <Etiqueta papel={f.prioridade === 'conversa' ? 'atencao' : 'neutro'}>
                  {t(PRIORIDADE[f.prioridade])}
                </Etiqueta>
                <span className="discreto pequeno">{quando(f.criadoEm)}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="discreto pequeno">{t('work.operation.queueEmpty')}</p>
        )}
      </section>

      <section className="cartao" aria-label={t('work.operation.prs')}>
        <h3 className="pequeno discreto">{t('work.operation.prsTitle')}</h3>
        <PrsVerificados prs={p.prs} />
      </section>

      <section className="cartao" aria-label={t('work.operation.contracts')}>
        <h3 className="pequeno discreto">{t('work.operation.contractsTitle')}</h3>
        {p.projetos.length ? (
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
          <p className="discreto pequeno">{t('work.operation.noContracts')}</p>
        )}
      </section>
    </div>
  )
}
