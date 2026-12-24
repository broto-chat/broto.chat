import type { PanelPr, ProjectLoop } from '@broto/types'
import { useState } from 'react'
import { api } from '../../cliente/api'
import { currentLanguage, useT } from '../../comum/i18n'
import { useLoad } from '../../ganchos/load'
import { Label } from '../../primitivas/base'
import { VerifiedPrs } from './VerifiedPrs'

const percent = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0)
const monthDay = (ts: number) =>
  new Date(ts).toLocaleDateString(currentLanguage(), { day: '2-digit', month: '2-digit' })

export function LacoProjeto({ ws, repositorio, prs }: { ws: string; repositorio: string; prs: PanelPr[] }) {
  const { t } = useT()
  const [loop, setLoop] = useState<ProjectLoop | null>(null)
  const [reason, setReason] = useState('')
  useLoad(
    (alive) =>
      api
        .lacoDoProjeto(ws, repositorio)
        .then((r) => {
          if (!alive()) return
          if (r.ok) setLoop(r.laco)
          else setReason(r.motivo)
        })
        .catch(() => alive() && setReason(t('work.loop.cannotRead'))),
    [ws, repositorio],
  )

  if (reason) return <p className="discreto pequeno laco-vazio">{reason}</p>
  if (!loop) return <p className="discreto pequeno laco-vazio">{t('work.loop.reading')}</p>
  const largest = Math.max(1, ...loop.semanas.map((s) => s.entregas))
  const rate = percent(loop.reversoes, loop.entregas)
  return (
    <div className="laco">
      <div className="laco-numeros">
        <p>
          <strong>{loop.entregas}</strong>
          <span className="discreto pequeno"> {t('work.loop.deliveries', { branch: loop.principal })}</span>
        </p>
        <p>
          <strong>{rate}%</strong>
          <span className="discreto pequeno"> {t('work.loop.reverted', { n: loop.reversoes })}</span>
        </p>
        <p>
          <strong>{percent(loop.verificacoes.passaram, loop.verificacoes.feitas)}%</strong>
          <span className="discreto pequeno">
            {' '}
            {t('work.loop.verifications', { n: loop.verificacoes.feitas })}
          </span>
        </p>
        <p>
          <strong>{loop.regras}</strong>
          <span className="discreto pequeno"> {t('work.loop.rules', { n: loop.portoes })}</span>
        </p>
      </div>

      <figure className="laco-semanas">
        <div
          className="laco-barras"
          role="img"
          aria-label={t('work.loop.perWeek', { list: loop.semanas.map((s) => s.entregas).join(', ') })}
        >
          {loop.semanas.map((s) => (
            <div
              key={s.inicio}
              className="laco-semana"
              title={t('work.loop.weekTitle', { n: s.entregas, reverted: s.reversoes })}
            >
              <span className="laco-barra" style={{ height: `${(s.entregas / largest) * 100}%` }}>
                {s.reversoes > 0 && (
                  <span
                    className="laco-reversao"
                    style={{ height: `${(s.reversoes / s.entregas) * 100}%` }}
                  />
                )}
              </span>
              <span className="discreto pequeno">{monthDay(s.inicio)}</span>
            </div>
          ))}
        </div>
        <figcaption className="discreto pequeno">{t('work.loop.legend')}</figcaption>
      </figure>

      <div className="laco-juntar">
        <p>
          <Label papel={loop.podeJuntar ? 'pronto' : 'neutro'}>
            {loop.podeJuntar ? t('work.loop.agentsMerge') : t('work.loop.personMerges')}
          </Label>
          <span className="discreto pequeno">
            {' '}
            {t('work.loop.level', { level: loop.nivel, name: loop.nomeDoNivel })}
          </span>
        </p>
        {loop.falta.length > 0 && (
          <ul className="laco-falta">
            {loop.falta.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        )}
        <p className="laco-passo">{loop.proximoPasso}</p>
      </div>

      {prs.length > 0 && (
        <div className="laco-prs">
          <p className="pequeno discreto">{t('work.loop.whoWroteVerified')}</p>
          <VerifiedPrs prs={prs} comRepositorio={false} />
        </div>
      )}
    </div>
  )
}
