import { DELEGACAO_ABERTA, type Delegacao } from '@broto/tipos'
import { useMemo, useState } from 'react'
import { api } from '../../cliente/api'
import { useEstado } from '../../cliente/store'
import { CartaoDelegacao } from '../../comum/Delegacao'
import { useT } from '../../comum/i18n'
import { useAvisos } from '../../ganchos/avisos'
import { useCarrega } from '../../ganchos/carga'
import { Broto } from '../../primitivas/Broto'
import { quando, Segmentado, Vazio } from '../../primitivas/base'
import { Escolha } from '../../primitivas/Escolha'

export function Pedidos() {
  const { t, plural } = useT()
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const [lista, setLista] = useState<Delegacao[] | null>(null)
  const [filtro, setFiltro] = useState<'abertos' | 'problemas' | 'todos'>('abertos')
  const [agente, setAgente] = useState('')

  useCarrega(
    () =>
      api
        .delegacoes(ws)
        .then(setLista)
        .catch(() => setLista([])),
    [ws],
  )
  useAvisos((a) => {
    if (a.tipo !== 'delegacao') return
    setLista((l) => (l ? [a.delegacao, ...l.filter((x) => x.id !== a.delegacao.id)] : l))
  })

  const contas = useMemo(() => {
    const m = new Map<string, { recebe: number; abertos: number; falhas: number; tempo: number[] }>()
    for (const d of lista ?? []) {
      const c = m.get(d.paraAgenteId) ?? { recebe: 0, abertos: 0, falhas: 0, tempo: [] }
      c.recebe++
      if (DELEGACAO_ABERTA.includes(d.estado)) c.abertos++
      if (['falhou', 'expirou'].includes(d.estado)) c.falhas++
      if (d.estado === 'concluida') c.tempo.push(d.atualizadoEm - d.criadoEm)
      m.set(d.paraAgenteId, c)
    }
    return m
  }, [lista])

  if (!painel || !lista) return <p className="discreto">{t('team.requests.loading')}</p>
  const visiveis = lista
    .filter((d) =>
      filtro === 'abertos'
        ? DELEGACAO_ABERTA.includes(d.estado)
        : filtro === 'problemas'
          ? ['falhou', 'expirou', 'cancelada'].includes(d.estado)
          : true,
    )
    .filter((d) => !agente || d.deAgenteId === agente || d.paraAgenteId === agente)
  const abertos = lista.filter((d) => DELEGACAO_ABERTA.includes(d.estado)).length
  const problemas = lista.filter((d) => ['falhou', 'expirou'].includes(d.estado)).length
  const concluidos = lista.filter((d) => d.estado === 'concluida')
  const fechados = lista.filter((d) => !DELEGACAO_ABERTA.includes(d.estado)).length
  const taxa = fechados ? Math.round((concluidos.length / fechados) * 100) : null
  const medio = concluidos.length
    ? Math.round(concluidos.reduce((s, d) => s + (d.atualizadoEm - d.criadoEm), 0) / concluidos.length / 1000)
    : 0
  const ranking = [...contas.entries()].sort((a, b) => b[1].recebe - a[1].recebe).slice(0, 6)

  return (
    <div className="pedidos">
      <div className="pedidos-numeros">
        <div>
          <strong>{abertos}</strong>
          <span>{t('team.requests.inProgress')}</span>
        </div>
        <div>
          <strong>{taxa === null ? '—' : `${taxa}%`}</strong>
          <span>{t('team.requests.answered')}</span>
        </div>
        <div>
          <strong>
            {medio
              ? medio < 60
                ? t('team.requests.seconds', { n: medio })
                : t('team.requests.minutes', { n: Math.round(medio / 60) })
              : '—'}
          </strong>
          <span>{t('team.requests.avgTime')}</span>
        </div>
        <div className={problemas ? 'alerta' : ''}>
          <strong>{problemas}</strong>
          <span>{t('team.requests.failed')}</span>
        </div>
      </div>
      {ranking.length > 0 && (
        <div className="pedidos-ranking">
          <p className="secao-titulo">{t('team.requests.ranking')}</p>
          <ul>
            {ranking.map(([id, c]) => {
              const a = painel.agentes.find((x) => x.id === id)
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
        <Segmentado
          rotulo={t('team.requests.filterLabel')}
          valor={filtro}
          muda={setFiltro}
          opcoes={[
            { valor: 'abertos', texto: t('team.requests.filterOpen', { n: abertos }) },
            { valor: 'problemas', texto: t('team.requests.filterProblems') },
            { valor: 'todos', texto: t('team.requests.filterAll') },
          ]}
        />
        <span className="espaco" />
        <Escolha
          rotulo={t('team.requests.agentLabel')}
          tamanho="p"
          valor={agente}
          muda={setAgente}
          opcoes={[
            { valor: '', rotulo: t('team.requests.allAgents') },
            ...painel.agentes.map((a) => ({ valor: a.id, rotulo: a.nome })),
          ]}
        />
      </div>
      {visiveis.length === 0 ? (
        <Vazio
          titulo={filtro === 'abertos' ? t('team.requests.emptyOpen') : t('team.requests.emptyAll')}
          texto={t('team.requests.emptyText')}
          estado="parado"
        />
      ) : (
        <ul className="pedidos-lista">
          {visiveis.map((d) => (
            <li key={d.id}>
              <CartaoDelegacao delegacaoId={d.id} />
              {d.estado === 'concluida' && d.resultado && (
                <details className="pedidos-resposta">
                  <summary>{t('team.requests.reply', { when: quando(d.atualizadoEm) })}</summary>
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
