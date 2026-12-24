import { screenLocale } from '@broto/types'
import { useState } from 'react'
import { ApiError, api } from '../../../cliente/api'
import { go } from '../../../cliente/route'
import { useEstado } from '../../../cliente/store'
import { useT } from '../../../comum/i18n'
import { useLoad } from '../../../ganchos/load'
import { Button } from '../../../primitivas/base'
import { Failure, Skeleton } from '../../../primitivas/States'
import {
  horaDeVolta,
  maiorPeriodo,
  totalDeTokens,
  type UsoDoPeriodo,
  type UsoDoPlano,
  visaoDoPlano,
} from './planoDeUso'

export function MedidorDoPlano() {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const [uso, setUso] = useState<UsoDoPlano | null>(null)
  const [falhou, setFalhou] = useState(false)
  const [semRota, setSemRota] = useState(false)
  const [tentativa, setTentativa] = useState(0)
  useLoad(() => {
    setFalhou(false)
    api
      .usoPlano(ws)
      .then(setUso)
      .catch((e) => {
        if (e instanceof ApiError && (e.status === 404 || e.status === 403)) setSemRota(true)
        else setFalhou(true)
      })
  }, [ws, tentativa])
  if (semRota) return null
  if (falhou)
    return (
      <Failure
        nivel="h3"
        titulo={t('settings.plan.loadFailed')}
        aoTentar={() => setTentativa((n) => n + 1)}
      />
    )
  if (!uso) return <Skeleton rotulo={t('settings.plan.loading')} linhas={2} />
  return <PlanoDeUso uso={uso} />
}

export function PlanoDeUso({ uso }: { uso: UsoDoPlano }) {
  const { t, plural } = useT()
  const ws = useEstado((e) => e.ws) as string
  const visao = visaoDoPlano(uso.conexao)
  const conta = uso.conexao.estado === 'sem_plano' ? null : uso.conexao
  const volta = conta ? horaDeVolta(conta.limiteAte) : null
  const maior = maiorPeriodo(uso)
  const numero = (n: number) => n.toLocaleString(screenLocale())
  const dolar = (v: number) =>
    v.toLocaleString(screenLocale(), { style: 'currency', currency: 'USD', minimumFractionDigits: 2 })
  const periodos: [string, UsoDoPeriodo][] = [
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
        {conta && <span className={`medidor-selo ${visao}`}>{t(`settings.plan.state.${conta.estado}`)}</span>}
      </header>
      {visao === 'vazio' && (
        <div className="medidor-vazio">
          <p>{t('settings.plan.empty.title')}</p>
          <p className="discreto">{t('settings.plan.empty.text')}</p>
          <Button pequeno onClick={() => go(`/w/${ws}/ajustes/ia`)}>
            {t('settings.plan.empty.action')}
          </Button>
        </div>
      )}
      {conta && (
        <p className="discreto">
          {conta.conta.id === null
            ? t(conta.conta.plano ? 'settings.plan.server.plan' : 'settings.plan.server', {
                plano: conta.conta.plano,
              })
            : t('settings.plan.account', { apelido: conta.conta.apelido, plano: conta.conta.plano })}
        </p>
      )}
      {visao === 'limite' && (
        <p role="status">
          {volta ? t('settings.plan.limit.back', { hora: volta }) : t('settings.plan.limit.soon')}
        </p>
      )}
      {visao === 'erro' && conta && (
        <div role="alert" className="medidor-erro">
          <p>
            {conta.estado === 'precisa_entrar'
              ? t('settings.plan.error.login')
              : t('settings.plan.error.off')}
          </p>
          <Button pequeno onClick={() => go(`/w/${ws}/ajustes/ia`)}>
            {t(conta.estado === 'precisa_entrar' ? 'settings.plan.error.enter' : 'settings.plan.error.see')}
          </Button>
        </div>
      )}
      {visao !== 'vazio' && (
        <>
          <ul className="medidor-lista">
            {periodos.map(([nome, p]) => (
              <li key={nome}>
                <span className="medidor-nome">{nome}</span>
                <span
                  className="medidor-barra"
                  role="img"
                  aria-label={t('settings.plan.bar', { periodo: nome, tokens: numero(totalDeTokens(p)) })}
                >
                  <span style={{ width: `${(totalDeTokens(p) / maior) * 100}%` }} />
                </span>
                <span className="medidor-valor">
                  {numero(p.execucoes)} {plural('settings.plan.runs', p.execucoes)} ·{' '}
                  {numero(totalDeTokens(p))} {t('settings.plan.tokens')}
                </span>
                <span className="medidor-equivalente">
                  {p.equivalente === null ? t('settings.plan.noPrice') : dolar(p.equivalente)}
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
