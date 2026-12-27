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
  label,
  name: nome,
  usage,
  withoutUsage,
}: {
  label: string
  name: string
  usage: AiAccountWindowUsage | undefined
  withoutUsage: boolean
}) {
  const { t } = useT()
  const number = (n: number) => n.toLocaleString(screenLocale())
  const percent = usage?.percentual ?? null
  const measured = usage?.execucoes
    ? t(usage.execucoes === 1 ? 'settings.ai.accounts.usage.one' : 'settings.ai.accounts.usage.other', {
        n: number(usage.execucoes),
        tokens: number(usage.entrada + usage.saida),
      })
    : ''
  if (percent === null)
    return (
      <span className="barra-uso-caixa">
        <span className="barra-uso-rotulo">{label}</span>
        <span className="uso-medido">
          {measured ||
            t(withoutUsage ? 'settings.ai.accounts.usage.none' : 'settings.ai.accounts.usage.unavailable')}
        </span>
      </span>
    )
  const level = usageLevel(percent, 100)
  return (
    <UsageBar
      label={label}
      name={nome}
      used={percent}
      ceiling={100}
      detail={measured}
      {...(usage?.voltaEm ? { renewal: resetText(t, usage.voltaEm) } : {})}
      text={[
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
  account,
  usage,
  withKey,
}: {
  account: string
  usage: AiAccountUsage | 'loading' | undefined
  withKey: boolean
}) {
  const { t } = useT()
  if (usage === 'loading') return <Skeleton label={t('settings.ai.accounts.usage.loading')} lines={2} />
  const onlyMeasuredHere = withKey && usage?.janela5h.percentual === null && usage.semana.percentual === null
  if (onlyMeasuredHere && usage.semana.execucoes === 0)
    return (
      <span className="uso-da-conta">
        <span className="uso-medido">{t('settings.ai.accounts.usage.noneInWeek')}</span>
      </span>
    )
  return (
    <span className="uso-da-conta">
      <Window
        label={t('settings.ai.accounts.usage.fiveHours')}
        name={t('settings.ai.accounts.usage.fiveHoursOf', { conta: account })}
        usage={usage?.janela5h}
        withoutUsage={onlyMeasuredHere}
      />
      <Window
        label={t('settings.ai.accounts.usage.week')}
        name={t('settings.ai.accounts.usage.weekOf', { conta: account })}
        usage={usage?.semana}
        withoutUsage={onlyMeasuredHere}
      />
    </span>
  )
}
