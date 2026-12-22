import type { LacoDoProjeto, PrNoPainel } from '@broto/tipos'
import { useState } from 'react'
import { api } from '../../cliente/api'
import { idiomaAtual, useT } from '../../comum/i18n'
import { useCarrega } from '../../ganchos/carga'
import { Etiqueta } from '../../primitivas/base'
import { PrsVerificados } from './PrsVerificados'

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0)
const diaMes = (ts: number) =>
  new Date(ts).toLocaleDateString(idiomaAtual(), { day: '2-digit', month: '2-digit' })

export function LacoProjeto({
  ws,
  repositorio,
  prs,
}: {
  ws: string
  repositorio: string
  prs: PrNoPainel[]
}) {
  const { t } = useT()
  const [laco, setLaco] = useState<LacoDoProjeto | null>(null)
  const [motivo, setMotivo] = useState('')
  useCarrega(
    (vivo) =>
      api
        .lacoDoProjeto(ws, repositorio)
        .then((r) => {
          if (!vivo()) return
          if (r.ok) setLaco(r.laco)
          else setMotivo(r.motivo)
        })
        .catch(() => vivo() && setMotivo(t('work.loop.cannotRead'))),
    [ws, repositorio],
  )

  if (motivo) return <p className="discreto pequeno laco-vazio">{motivo}</p>
  if (!laco) return <p className="discreto pequeno laco-vazio">{t('work.loop.reading')}</p>
  const maior = Math.max(1, ...laco.semanas.map((s) => s.entregas))
  const taxa = pct(laco.reversoes, laco.entregas)
  return (
    <div className="laco">
      <div className="laco-numeros">
        <p>
          <strong>{laco.entregas}</strong>
          <span className="discreto pequeno"> {t('work.loop.deliveries', { branch: laco.principal })}</span>
        </p>
        <p>
          <strong>{taxa}%</strong>
          <span className="discreto pequeno"> {t('work.loop.reverted', { n: laco.reversoes })}</span>
        </p>
        <p>
          <strong>{pct(laco.verificacoes.passaram, laco.verificacoes.feitas)}%</strong>
          <span className="discreto pequeno">
            {' '}
            {t('work.loop.verifications', { n: laco.verificacoes.feitas })}
          </span>
        </p>
        <p>
          <strong>{laco.regras}</strong>
          <span className="discreto pequeno"> {t('work.loop.rules', { n: laco.portoes })}</span>
        </p>
      </div>

      <figure className="laco-semanas">
        <div
          className="laco-barras"
          role="img"
          aria-label={t('work.loop.perWeek', { list: laco.semanas.map((s) => s.entregas).join(', ') })}
        >
          {laco.semanas.map((s) => (
            <div
              key={s.inicio}
              className="laco-semana"
              title={t('work.loop.weekTitle', { n: s.entregas, reverted: s.reversoes })}
            >
              <span className="laco-barra" style={{ height: `${(s.entregas / maior) * 100}%` }}>
                {s.reversoes > 0 && (
                  <span
                    className="laco-reversao"
                    style={{ height: `${(s.reversoes / s.entregas) * 100}%` }}
                  />
                )}
              </span>
              <span className="discreto pequeno">{diaMes(s.inicio)}</span>
            </div>
          ))}
        </div>
        <figcaption className="discreto pequeno">{t('work.loop.legend')}</figcaption>
      </figure>

      <div className="laco-juntar">
        <p>
          <Etiqueta papel={laco.podeJuntar ? 'pronto' : 'neutro'}>
            {laco.podeJuntar ? t('work.loop.agentsMerge') : t('work.loop.personMerges')}
          </Etiqueta>
          <span className="discreto pequeno">
            {' '}
            {t('work.loop.level', { level: laco.nivel, name: laco.nomeDoNivel })}
          </span>
        </p>
        {laco.falta.length > 0 && (
          <ul className="laco-falta">
            {laco.falta.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        )}
        <p className="laco-passo">{laco.proximoPasso}</p>
      </div>

      {prs.length > 0 && (
        <div className="laco-prs">
          <p className="pequeno discreto">{t('work.loop.whoWroteVerified')}</p>
          <PrsVerificados prs={prs} comRepositorio={false} />
        </div>
      )}
    </div>
  )
}
