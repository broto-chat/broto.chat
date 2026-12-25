import { type AiAccountUsage, type AiAccountWindowUsage, screenLocale } from '@broto/types'
import { useT } from '../../../common/i18n'
import { baseHour } from '../../../primitives/base'
import { Skeleton } from '../../../primitives/States'
import { UsageBar, usageLevel } from '../../../primitives/UsageBar'

type T = ReturnType<typeof useT>['t']

export function resetText(t: T, at: number, now = Date.now()) {
  if (new Date(at).toDateString() === new Date(now).toDateString())
    return t('settings.ai.accounts.usage.resetsAt', { hora: baseHour(at) })
  return t('settings.ai.accounts.usage.resets', {
    quando: new Date(at).toLocaleString(screenLocale(), {
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }),
  })
}

function Window({
  rotulo,
  nome,
  uso,
  semUso,
}: {
  rotulo: string
  nome: string
  uso: AiAccountWindowUsage | undefined
  semUso: boolean
}) {
  const { t } = useT()
  const number = (n: number) => n.toLocaleString(screenLocale())
  const percent = uso?.percentual ?? null
  const measured = uso?.execucoes
    ? t(uso.execucoes === 1 ? 'settings.ai.accounts.usage.one' : 'settings.ai.accounts.usage.other', {
        n: number(uso.execucoes),
        tokens: number(uso.entrada + uso.saida),
      })
    : ''
  if (percent === null)
    return (
      <span className="barra-uso-caixa">
        <span className="barra-uso-rotulo">{rotulo}</span>
        <span className="uso-medido">
          {measured ||
            t(semUso ? 'settings.ai.accounts.usage.none' : 'settings.ai.accounts.usage.unavailable')}
        </span>
      </span>
    )
  const level = usageLevel(percent, 100)
  return (
    <UsageBar
      rotulo={rotulo}
      nome={nome}
      usado={percent}
      teto={100}
      detalhe={measured}
      {...(uso?.voltaEm ? { renova: resetText(t, uso.voltaEm) } : {})}
      texto={[
        t('settings.ai.accounts.usage.used', { n: number(percent) }),
        level === 'perto' ? t('settings.ai.accounts.usage.near') : '',
        level === 'no-teto' ? t('settings.ai.accounts.usage.reached') : '',
      ]
        .filter(Boolean)
        .join(' · ')}
    />
  )
}

export function AccountUsage({
  conta,
  uso,
  comChave,
}: {
  conta: string
  uso: AiAccountUsage | 'loading' | undefined
  comChave: boolean
}) {
  const { t } = useT()
  if (uso === 'loading') return <Skeleton rotulo={t('settings.ai.accounts.usage.loading')} linhas={2} />
  const onlyMeasuredHere = comChave && uso?.janela5h.percentual === null && uso.semana.percentual === null
  if (onlyMeasuredHere && uso.semana.execucoes === 0)
    return (
      <span className="uso-da-conta">
        <span className="uso-medido">{t('settings.ai.accounts.usage.noneInWeek')}</span>
      </span>
    )
  return (
    <span className="uso-da-conta">
      <Window
        rotulo={t('settings.ai.accounts.usage.fiveHours')}
        nome={t('settings.ai.accounts.usage.fiveHoursOf', { conta })}
        uso={uso?.janela5h}
        semUso={onlyMeasuredHere}
      />
      <Window
        rotulo={t('settings.ai.accounts.usage.week')}
        nome={t('settings.ai.accounts.usage.weekOf', { conta })}
        uso={uso?.semana}
        semUso={onlyMeasuredHere}
      />
    </span>
  )
}
