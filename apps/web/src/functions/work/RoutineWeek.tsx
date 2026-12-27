import { next } from '@broto/types/cron'
import { useState } from 'react'
import type { RoutineDetail } from '../../client/api'
import { useAppState } from '../../client/store'
import { currentLanguage, useT } from '../../common/i18n'
import { Broto } from '../../primitives/Broto'
import { baseHour, when } from '../../primitives/base'
import { Icon } from '../../primitives/Icon'

type Time = { r: RoutineDetail; em: number }

const moreDays = (ts: number, n: number) => {
  const d = new Date(ts)
  d.setDate(d.getDate() + n)
  return d.getTime()
}

export function RoutineWeek({
  routines,
  timezone,
  onSeeList,
}: {
  routines: RoutineDetail[]
  timezone: string
  onSeeList: () => void
}) {
  const { t } = useT()
  const agents = useAppState((e) => e.painel?.agentes) ?? []
  const [detour, setDetour] = useState(0)
  const now = Date.now()
  const today = new Date().setHours(0, 0, 0, 0)
  const second = moreDays(today, -((new Date(today).getDay() + 6) % 7) + detour * 7)
  const days = Array.from({ length: 7 }, (_, i) => moreDays(second, i))
  const end = moreDays(second, 7)
  const times: Time[] = []
  for (const r of routines) {
    if (r.gatilho !== 'schedule') continue
    const lastOne = r.ultimaEm && r.ultimaEm >= second && r.ultimaEm < end ? r.ultimaEm : null
    if (lastOne) times.push({ r, em: lastOne })
    if (!r.ativa) continue
    if (r.quando === 'once') {
      if (r.proximaEm && r.proximaEm >= second && r.proximaEm < end) times.push({ r, em: r.proximaEm })
      continue
    }
    let ts = Math.max(second, r.criadoEm) - 1
    for (let i = 0; i < 80; i++) {
      try {
        ts = next(r.quando, ts, timezone)
      } catch {
        break
      }
      if (ts >= end) break
      if (!lastOne || Math.abs(ts - lastOne) > 12 * 3_600_000) times.push({ r, em: ts })
    }
  }
  const failure = routines.find((r) => r.ultimoEstado === 'failed' && r.ultimaEm)
  const byAddress = routines.filter((r) => r.gatilho !== 'schedule').map((r) => r.nome)
  const interval = new Intl.DateTimeFormat(currentLanguage(), { day: 'numeric', month: 'long' }).formatRange(
    second,
    days[6] as number,
  )
  return (
    <div className="semana">
      <div className="semana-topo">
        <h2>{interval}</h2>
        <button
          type="button"
          className="secoes-icone"
          aria-label={t('work.routines.previousWeek')}
          onClick={() => setDetour((d) => d - 1)}
        >
          <Icon name="esquerda" size={15} />
        </button>
        <button
          type="button"
          className="secoes-icone"
          aria-label={t('work.routines.nextWeek')}
          onClick={() => setDetour((d) => d + 1)}
        >
          <Icon name="direita" size={15} />
        </button>
        {failure?.ultimaEm && (
          <button type="button" className="semana-falha" onClick={onSeeList}>
            {t('work.routines.weekFailed', { name: failure.nome, when: when(failure.ultimaEm) })}
          </button>
        )}
      </div>
      <div className="semana-grade">
        {days.map((d) => {
          const isToday = d === today
          const data = new Date(d)
          const ofDay = times.filter((v) => v.em >= d && v.em < moreDays(d, 1)).sort((a, b) => a.em - b.em)
          return (
            <section key={d} className={`semana-coluna ${isToday ? 'hoje' : ''}`}>
              <header>
                <span>
                  {isToday
                    ? t('work.routines.today')
                    : data.toLocaleDateString(currentLanguage(), { weekday: 'short' }).replace('.', '')}
                </span>
                <strong>{data.getDate()}</strong>
              </header>
              {ofDay.map((v) => {
                const a = agents.find((x) => x.id === v.r.agenteId)
                const failed = v.em === v.r.ultimaEm && v.r.ultimoEstado === 'failed'
                return (
                  <div
                    key={`${v.r.id}-${v.em}`}
                    className={`semana-item ${v.em < now ? 'passada' : ''}`}
                    title={`${v.r.nome} · ${a?.nome ?? ''}`}
                  >
                    <time>{baseHour(v.em)}</time>
                    {a && <Broto color={a.cor} agentId={a.id} expression={a.expressao} size={18} />}
                    <span>{v.r.nome}</span>
                    {failed && <i role="img" aria-label={t('work.routines.failedLabel')} />}
                  </div>
                )
              })}
            </section>
          )
        })}
      </div>
      <p className="semana-nota">
        {t('work.routines.weekNote')}
        {byAddress.length > 0 && ` ${t('work.routines.weekNoteWebhook', { names: byAddress.join(', ') })}`}
      </p>
    </div>
  )
}
