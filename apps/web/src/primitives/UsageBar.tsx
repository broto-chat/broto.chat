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
  rotulo,
  usado,
  teto,
  formata = (v) => v.toLocaleString(screenLocale()),
  avisarEm = 0.8,
  carregando = false,
  erro = false,
  aoTentar,
  texto,
  detalhe,
  renova,
  nome,
}: {
  rotulo: string
  usado?: number
  teto?: number | null
  formata?: (v: number) => string
  avisarEm?: number
  carregando?: boolean
  erro?: boolean
  aoTentar?: () => void
  texto?: string
  detalhe?: string
  renova?: string
  nome?: string
}) {
  if (carregando)
    return <Skeleton rotulo={translate('ui.usage.loading', { label: rotulo.toLowerCase() })} linhas={2} />
  if (erro)
    return (
      <div className="barra-uso-caixa nivel-erro" role="alert">
        <span className="barra-uso-rotulo">{rotulo}</span>
        <span className="barra-uso-texto">
          {translate('ui.usage.unreadable')}{' '}
          {aoTentar && (
            <button type="button" className="barra-uso-tentar" onClick={aoTentar}>
              {translate('ui.states.retry')}
            </button>
          )}
        </span>
      </div>
    )
  if (usado === undefined) {
    return (
      <div className="barra-uso-caixa nivel-vazio">
        <span className="barra-uso-rotulo">{rotulo}</span>
        <span className="barra-uso-texto discreto">{translate('ui.usage.none')}</span>
      </div>
    )
  }
  const limit = teto ?? null
  const level = usageLevel(usado, limit, avisarEm)
  const fraction = limit === null ? 0 : limit <= 0 ? 1 : Math.min(1, usado / limit)
  const percent = Math.round(fraction * 100)
  const values =
    texto ??
    (limit === null
      ? formata(usado)
      : translate('ui.usage.of', { used: formata(usado), cap: formata(limit) }))
  const notice = texto ? '' : NOTICE[level]()
  return (
    <div className={`barra-uso-caixa nivel-${level}`}>
      <span className="barra-uso-rotulo">{rotulo}</span>
      <span className="barra-uso-texto">
        <strong>{values}</strong>
        {notice && <span className="barra-uso-aviso"> · {notice}</span>}
      </span>
      {renova && <span className="barra-uso-texto">{renova}</span>}
      {detalhe && <span className="uso-medido">{detalhe}</span>}
      {limit !== null && (
        <span
          className="barra-uso-trilho"
          role="progressbar"
          aria-label={nome ?? rotulo}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-valuetext={[texto ?? `${values}, ${percent}%`, notice, renova].filter(Boolean).join('. ')}
        >
          <span className="barra-uso-preenche" style={{ width: `${Math.max(2, fraction * 100)}%` }} />
        </span>
      )}
    </div>
  )
}
