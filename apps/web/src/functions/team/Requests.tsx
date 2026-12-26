import { type Delegation, OPEN_DELEGATION } from '@broto/types'
import { useMemo, useState } from 'react'
import { api } from '../../client/api'
import { useAppState } from '../../client/store'
import { DelegationCard } from '../../common/Delegation'
import { useT } from '../../common/i18n'
import { useFetched } from '../../hooks/fetched'
import { useNotices } from '../../hooks/notices'
import { Broto } from '../../primitives/Broto'
import { Empty, Segmented, when } from '../../primitives/base'
import { Choice } from '../../primitives/Choice'
import { Failure } from '../../primitives/States'

export function Requests() {
  const { t, plural } = useT()
  const ws = useAppState((e) => e.ws) as string
  const panel = useAppState((e) => e.painel)
  const [filter, setFilter] = useState<'abertos' | 'problemas' | 'todos'>('abertos')
  const [agent, setAgent] = useState('')

  const requests = useFetched(() => api.delegacoes(ws), [ws])
  const list = requests.data
  useNotices((a) => {
    if (a.tipo !== 'delegacao') return
    requests.change((l) => [a.delegacao, ...l.filter((x) => x.id !== a.delegacao.id)])
  })

  const accounts = useMemo(() => {
    const m = new Map<string, { recebe: number; abertos: number; falhas: number; tempo: number[] }>()
    for (const d of list ?? []) {
      const c = m.get(d.paraAgenteId) ?? { recebe: 0, abertos: 0, falhas: 0, tempo: [] }
      c.recebe++
      if (OPEN_DELEGATION.includes(d.estado)) c.abertos++
      if (['failed', 'expired'].includes(d.estado)) c.falhas++
      if (d.estado === 'completed') c.tempo.push(d.atualizadoEm - d.criadoEm)
      m.set(d.paraAgenteId, c)
    }
    return m
  }, [list])

  if (requests.failed) return <Failure nivel="h3" aoTentar={requests.retry} />
  if (!panel || !list) return <p className="discreto">{t('team.requests.loading')}</p>
  const visible = list
    .filter((d) =>
      filter === 'abertos'
        ? OPEN_DELEGATION.includes(d.estado)
        : filter === 'problemas'
          ? ['failed', 'expired', 'canceled'].includes(d.estado)
          : true,
    )
    .filter((d) => !agent || d.deAgenteId === agent || d.paraAgenteId === agent)
  const abertos = list.filter((d) => OPEN_DELEGATION.includes(d.estado)).length
  const problems = list.filter((d) => ['failed', 'expired'].includes(d.estado)).length
  const completed = list.filter((d) => d.estado === 'completed')
  const closed = list.filter((d) => !OPEN_DELEGATION.includes(d.estado)).length
  const rate = closed ? Math.round((completed.length / closed) * 100) : null
  const medium = completed.length
    ? Math.round(completed.reduce((s, d) => s + (d.atualizadoEm - d.criadoEm), 0) / completed.length / 1000)
    : 0
  const ranking = [...accounts.entries()].sort((a, b) => b[1].recebe - a[1].recebe).slice(0, 6)

  return (
    <div className="pedidos">
      <div className="pedidos-numeros">
        <div>
          <strong>{abertos}</strong>
          <span>{t('team.requests.inProgress')}</span>
        </div>
        <div>
          <strong>{rate === null ? '—' : `${rate}%`}</strong>
          <span>{t('team.requests.answered')}</span>
        </div>
        <div>
          <strong>
            {medium
              ? medium < 60
                ? t('team.requests.seconds', { n: medium })
                : t('team.requests.minutes', { n: Math.round(medium / 60) })
              : '—'}
          </strong>
          <span>{t('team.requests.avgTime')}</span>
        </div>
        <div className={problems ? 'alerta' : ''}>
          <strong>{problems}</strong>
          <span>{t('team.requests.failed')}</span>
        </div>
      </div>
      {ranking.length > 0 && (
        <div className="pedidos-ranking">
          <p className="secao-titulo">{t('team.requests.ranking')}</p>
          <ul>
            {ranking.map(([id, c]) => {
              const a = panel.agentes.find((x) => x.id === id)
              if (!a) return null
              return (
                <li key={id}>
                  <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={18} />
                  <span>{a.nome}</span>
                  <span className="pedidos-barra">
                    <i style={{ width: `${(c.recebe / (ranking[0]?.[1].recebe || 1)) * 100}%` }} />
                  </span>
                  <span className="discreto pequeno">
                    {c.recebe} · {plural('team.requests.open', c.abertos)}
                    {c.falhas ? ` · ${plural('team.requests.failure', c.falhas)}` : ''}
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      )}
      <div className="linha pedidos-filtros">
        <Segmented
          rotulo={t('team.requests.filterLabel')}
          valor={filter}
          muda={setFilter}
          opcoes={[
            { valor: 'abertos', texto: t('team.requests.filterOpen', { n: abertos }) },
            { valor: 'problemas', texto: t('team.requests.filterProblems') },
            { valor: 'todos', texto: t('team.requests.filterAll') },
          ]}
        />
        <span className="espaco" />
        <Choice
          rotulo={t('team.requests.agentLabel')}
          tamanho="p"
          valor={agent}
          muda={setAgent}
          opcoes={[
            { valor: '', rotulo: t('team.requests.allAgents') },
            ...panel.agentes.map((a) => ({ valor: a.id, rotulo: a.nome })),
          ]}
        />
      </div>
      {visible.length === 0 ? (
        <Empty
          titulo={filter === 'abertos' ? t('team.requests.emptyOpen') : t('team.requests.emptyAll')}
          texto={t('team.requests.emptyText')}
          estado="idle"
        />
      ) : (
        <ul className="pedidos-lista">
          {visible.map((d) => (
            <li key={d.id}>
              <DelegationCard delegacaoId={d.id} />
              {d.estado === 'completed' && d.resultado && (
                <details className="pedidos-resposta">
                  <summary>{t('team.requests.reply', { when: when(d.atualizadoEm) })}</summary>
                  <p>{d.resultado.slice(0, 1200)}</p>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
