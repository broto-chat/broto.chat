import { screenLocale } from '@broto/types'
import { useState } from 'react'
import { ApiError, api } from '../../../client/api'
import { go } from '../../../client/route'
import { useAppState } from '../../../client/store'
import { useT } from '../../../common/i18n'
import { useLoad } from '../../../hooks/load'
import { Button } from '../../../primitives/base'
import { Failure, Skeleton } from '../../../primitives/States'
import {
  largestPeriod,
  planView,
  rollbackHour,
  tokensTotal,
  type UsoDoPeriodo,
  type UsoDoPlano,
} from './usagePlan'

export function PlanMeter() {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const [usage, setUsage] = useState<UsoDoPlano | null>(null)
  const [failed, setFailed] = useState(false)
  const [withoutRoute, setWithoutRoute] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useLoad(() => {
    setFailed(false)
    api
      .usoPlano(ws)
      .then(setUsage)
      .catch((e) => {
        if (e instanceof ApiError && (e.status === 404 || e.status === 403)) setWithoutRoute(true)
        else setFailed(true)
      })
  }, [ws, attempt])
  if (withoutRoute) return null
  if (failed)
    return (
      <Failure nivel="h3" titulo={t('settings.plan.loadFailed')} aoTentar={() => setAttempt((n) => n + 1)} />
    )
  if (!usage) return <Skeleton rotulo={t('settings.plan.loading')} linhas={2} />
  return <UsagePlan uso={usage} />
}

export function UsagePlan({ uso }: { uso: UsoDoPlano }) {
  const { t, plural } = useT()
  const ws = useAppState((e) => e.ws) as string
  const view = planView(uso.conexao)
  const account = uso.conexao.estado === 'sem_plano' ? null : uso.conexao
  const rollback = account ? rollbackHour(account.limiteAte) : null
  const largest = largestPeriod(uso)
  const number = (n: number) => n.toLocaleString(screenLocale())
  const dollar = (v: number) =>
    v.toLocaleString(screenLocale(), { style: 'currency', currency: 'USD', minimumFractionDigits: 2 })
  const periods: [string, UsoDoPeriodo][] = [
    [t('settings.plan.today'), uso.hoje],
    [t('settings.plan.days7'), uso.seteDias],
    [t('settings.plan.month'), uso.mes],
  ]
  return (
    <section className="cartao medidor-plano" aria-labelledby="plano-titulo">
      <header className="medidor-topo">
        <h3 id="plano-titulo" className="pequeno">
          {t('settings.plan.title')}
        </h3>
        {account && (
          <span className={`medidor-selo ${view}`}>{t(`settings.plan.state.${account.estado}`)}</span>
        )}
      </header>
      {view === 'vazio' && (
        <div className="medidor-vazio">
          <p>{t('settings.plan.empty.title')}</p>
          <p className="discreto">{t('settings.plan.empty.text')}</p>
          <Button pequeno onClick={() => go(`/w/${ws}/settings/ai`)}>
            {t('settings.plan.empty.action')}
          </Button>
        </div>
      )}
      {account && (
        <p className="discreto">
          {account.conta.id === null
            ? t(account.conta.plano ? 'settings.plan.server.plan' : 'settings.plan.server', {
                plano: account.conta.plano,
              })
            : t('settings.plan.account', { apelido: account.conta.apelido, plano: account.conta.plano })}
        </p>
      )}
      {view === 'limite' && (
        <p role="status">
          {rollback ? t('settings.plan.limit.back', { hora: rollback }) : t('settings.plan.limit.soon')}
        </p>
      )}
      {view === 'erro' && account && (
        <div role="alert" className="medidor-erro">
          <p>
            {account.estado === 'precisa_entrar'
              ? t('settings.plan.error.login')
              : t('settings.plan.error.off')}
          </p>
          <Button pequeno onClick={() => go(`/w/${ws}/settings/ai`)}>
            {t(account.estado === 'precisa_entrar' ? 'settings.plan.error.enter' : 'settings.plan.error.see')}
          </Button>
        </div>
      )}
      {view !== 'vazio' && (
        <>
          <ul className="medidor-lista">
            {periods.map(([name, p]) => (
              <li key={name}>
                <span className="medidor-nome">{name}</span>
                <span
                  className="medidor-barra"
                  role="img"
                  aria-label={t('settings.plan.bar', { periodo: name, tokens: number(tokensTotal(p)) })}
                >
                  <span style={{ width: `${(tokensTotal(p) / largest) * 100}%` }} />
                </span>
                <span className="medidor-valor">
                  {number(p.execucoes)} {plural('settings.plan.runs', p.execucoes)} · {number(tokensTotal(p))}{' '}
                  {t('settings.plan.tokens')}
                </span>
                <span className="medidor-equivalente">
                  {p.equivalente === null ? t('settings.plan.noPrice') : dollar(p.equivalente)}
                </span>
              </li>
            ))}
          </ul>
          <p className="discreto pequeno">{t('settings.plan.footnote')}</p>
        </>
      )}
    </section>
  )
}
