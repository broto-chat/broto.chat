import { screenLocale, translate } from '@broto/types'
import { Skeleton } from './States'

export type UsageLevel = 'livre' | 'ok' | 'perto' | 'no-teto'

export function usageLevel(used: number, ceiling: number | null, notifyIn = 0.8): UsageLevel {
  if (ceiling === null) return 'livre'
  if (ceiling <= 0 || used >= ceiling) return 'no-teto'
  return used / ceiling >= notifyIn ? 'perto' : 'ok'
}

const NOTICE: Record<UsageLevel, () => string> = {
  livre: () => translate('ui.usage.noCap'),
  ok: () => '',
  perto: () => translate('ui.usage.nearCap'),
  'no-teto': () => translate('ui.usage.atCap'),
}

export function UsageBar({
  label,
  used,
  ceiling,
  format = (v) => v.toLocaleString(screenLocale()),
  notifyIn = 0.8,
  loading = false,
  error = false,
  onTry,
  text,
  detail: detalhe,
  renewal,
  name: nome,
}: {
  label: string
  used?: number
  ceiling?: number | null
  format?: (v: number) => string
  notifyIn?: number
  loading?: boolean
  error?: boolean
  onTry?: () => void
  text?: string
  detail?: string
  renewal?: string
  name?: string
}) {
  if (loading)
    return <Skeleton label={translate('ui.usage.loading', { label: label.toLowerCase() })} lines={2} />
  if (error)
    return (
      <div className="barra-uso-caixa nivel-erro" role="alert">
        <span className="barra-uso-rotulo">{label}</span>
        <span className="barra-uso-texto">
          {translate('ui.usage.unreadable')}{' '}
          {onTry && (
            <button type="button" className="barra-uso-tentar" onClick={onTry}>
              {translate('ui.states.retry')}
            </button>
          )}
        </span>
      </div>
    )
  if (used === undefined) {
    return (
      <div className="barra-uso-caixa nivel-vazio">
        <span className="barra-uso-rotulo">{label}</span>
        <span className="barra-uso-texto discreto">{translate('ui.usage.none')}</span>
      </div>
    )
  }
  const limit = ceiling ?? null
  const level = usageLevel(used, limit, notifyIn)
  const fraction = limit === null ? 0 : limit <= 0 ? 1 : Math.min(1, used / limit)
  const percent = Math.round(fraction * 100)
  const values =
    text ??
    (limit === null ? format(used) : translate('ui.usage.of', { used: format(used), cap: format(limit) }))
  const notice = text ? '' : NOTICE[level]()
  return (
    <div className={`barra-uso-caixa nivel-${level}`}>
      <span className="barra-uso-rotulo">{label}</span>
      <span className="barra-uso-texto">
        <strong>{values}</strong>
        {notice && <span className="barra-uso-aviso"> · {notice}</span>}
      </span>
      {renewal && <span className="barra-uso-texto">{renewal}</span>}
      {detalhe && <span className="uso-medido">{detalhe}</span>}
      {limit !== null && (
        <span
          className="barra-uso-trilho"
          role="progressbar"
          aria-label={nome ?? label}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-valuetext={[text ?? `${values}, ${percent}%`, notice, renewal].filter(Boolean).join('. ')}
        >
          <span className="barra-uso-preenche" style={{ width: `${Math.max(2, fraction * 100)}%` }} />
        </span>
      )}
    </div>
  )
}
