import {
  type Action,
  type ActionCategory,
  type ActionDecision,
  type Agent,
  type AutonomyLayers,
  type AutonomyMode,
  type AutonomyPolicy,
  CATEGORIES,
  type Department,
  decide,
  MODES,
  modeName,
  modeOf,
  modeOrder,
  screenLocale,
  translate,
  type Workspace,
  type WorkspacePolicy,
} from '@broto/types'
import { Icon } from './Icon'

const EXAMPLE: Record<ActionCategory, Pick<Action, 'risco' | 'nivel'>> = {
  dinheiro: { risco: 'high', nivel: 'write' },
  mensagens: { risco: 'medium', nivel: 'write' },
  apagar: { risco: 'high', nivel: 'write' },
  segredos: { risco: 'medium', nivel: 'write' },
  comandos: { risco: 'high', nivel: 'write' },
  computador: { risco: 'medium', nivel: 'write' },
  internet: { risco: 'low', nivel: 'read' },
  apps: { risco: 'medium', nivel: 'write' },
  agentes: { risco: 'low', nivel: 'write' },
  arquivos: { risco: 'low', nivel: 'write' },
  tarefas: { risco: 'low', nivel: 'write' },
  conhecimento: { risco: 'low', nivel: 'write' },
  gestao: { risco: 'high', nivel: 'write' },
}

const exampleText = (c: ActionCategory) => translate(`ui.autonomy.example.${c}`)

export const agentLayers = (a: Agent, ws: Workspace, departments: Department[]): AutonomyLayers => {
  const s = departments.find((x) => x.id === a.setorId)
  return {
    workspace: ws.ajustes.autonomia,
    setor: s ? { nome: s.nome, politica: s.autonomia } : null,
    agente: { nome: a.nome, politica: a.autonomia, sempreAprovado: a.sempreAprovado },
  }
}

export const decideCategory = (c: ActionCategory, layers: AutonomyLayers) =>
  decide({ ferramenta: `exemplo:${c}`, categoria: c, ...EXAMPLE[c] }, layers)

const LABEL: Record<ActionDecision, string> = {
  get permitir() {
    return translate('ui.autonomy.allow')
  },
  get perguntar() {
    return translate('ui.autonomy.ask')
  },
  get negar() {
    return translate('ui.autonomy.deny')
  },
}
const ICON: Record<ActionDecision, string> = { permitir: 'ok', perguntar: 'cadeado', negar: 'x' }

export function Effect({ layers, compact }: { layers: AutonomyLayers; compact?: boolean }) {
  const lines = CATEGORIES.map((c) => ({ c, v: decideCategory(c.id, layers) }))
  const account = (d: ActionDecision) => lines.filter((l) => l.v.decisao === d).length
  return (
    <div className={`efeito ${compact ? 'compacto' : ''}`}>
      <p className="efeito-placar">
        <span className="ef-permitir">{translate('ui.autonomy.alone', { n: account('permitir') })}</span>
        <span className="ef-perguntar">{translate('ui.autonomy.withOk', { n: account('perguntar') })}</span>
        {account('negar') > 0 && (
          <span className="ef-negar">{translate('ui.autonomy.never', { n: account('negar') })}</span>
        )}
      </p>
      <ul>
        {lines.map(({ c, v }) => (
          <li key={c.id} title={v.motivo}>
            <span className={`ef-${v.decisao}`}>
              <Icon name={ICON[v.decisao]} size={12} />
            </span>
            <span className="efeito-nome">{compact ? c.nome : exampleText(c.id)}</span>
            <span className="espaco" />
            <span className={`efeito-decisao ef-${v.decisao}`}>{LABEL[v.decisao]}</span>
            {!compact && <span className="efeito-motivo">{v.motivo}</span>}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function ChooseMode({
  value,
  onChange,
  inherited,
  ceiling,
  disabled,
}: {
  value: AutonomyMode | null
  onChange: (m: AutonomyMode | null) => void
  inherited?: { modo: AutonomyMode; de: string } | null
  ceiling?: AutonomyMode
  disabled?: boolean
}) {
  return (
    <fieldset className="modos" aria-label={translate('ui.autonomy.mode')}>
      {inherited !== undefined && (
        <button
          type="button"
          aria-pressed={value === null}
          className={`modo ${value === null ? 'sel' : ''}`}
          disabled={disabled}
          onClick={() => onChange(null)}
        >
          <span className="modo-nome">{translate('ui.autonomy.inherit')}</span>
          <span className="modo-sub">
            {inherited
              ? translate('ui.autonomy.inherited', { mode: modeName(inherited.modo), from: inherited.de })
              : translate('ui.autonomy.fromWorkspace')}
          </span>
        </button>
      )}
      {MODES.map((m) => {
        const above = ceiling !== undefined && modeOrder(m.id) > modeOrder(ceiling)
        return (
          <button
            key={m.id}
            type="button"
            aria-pressed={value === m.id}
            className={`modo modo-${m.id} ${value === m.id ? 'sel' : ''}`}
            disabled={disabled || above}
            title={above ? translate('ui.autonomy.aboveCapLong') : m.descricao}
            onClick={() => onChange(m.id)}
          >
            <span className="modo-barras" aria-hidden="true">
              {[0, 1, 2, 3].map((i) => (
                <i key={i} className={i <= modeOrder(m.id) ? 'cheia' : ''} />
              ))}
            </span>
            <span className="modo-nome">{m.nome}</span>
            <span className="modo-sub">{above ? translate('ui.autonomy.aboveCap') : m.curto}</span>
          </button>
        )
      })}
    </fieldset>
  )
}

export function Rules({
  policy,
  onChange,
  inherited,
  disabled,
  categories,
}: {
  policy: AutonomyPolicy
  onChange: (p: AutonomyPolicy) => void
  categories?: readonly ActionCategory[]
  inherited?: { alvo: string; decisao: ActionDecision; de: string }[]
  disabled?: boolean
}) {
  const value = (c: ActionCategory) => policy.regras.find((r) => r.alvo === `cat:${c}`)?.decisao ?? ''
  const put = (c: ActionCategory, d: ActionDecision | '') =>
    onChange({
      ...policy,
      regras: [
        ...policy.regras.filter((r) => r.alvo !== `cat:${c}`),
        ...(d ? [{ alvo: `cat:${c}` as const, decisao: d }] : []),
      ],
    })
  const tools = policy.regras.filter((r) => r.alvo.startsWith('ferramenta:'))
  return (
    <div className="regras-auto">
      <ul>
        {CATEGORIES.filter((c) => !categories || categories.includes(c.id)).map((c) => {
          const v = value(c.id)
          const up = inherited?.find((h) => h.alvo === `cat:${c.id}`)
          return (
            <li key={c.id}>
              <span className="regra-textos">
                <span className="regra-nome">
                  {c.nome}
                  {c.sensivel && <span className="regra-sensivel">{translate('ui.autonomy.sensitive')}</span>}
                </span>
                <span className="regra-desc">
                  {c.descricao}
                  {up && (
                    <span className={`regra-cima ef-${up.decisao}`}>
                      {' '}
                      · {up.de}: {LABEL[up.decisao]}
                    </span>
                  )}
                </span>
              </span>
              <fieldset
                className="segmentado regra-seg"
                aria-label={translate('ui.autonomy.ruleFor', { name: c.nome })}
                disabled={disabled}
              >
                {(
                  [
                    ['', translate('ui.autonomy.byMode')],
                    ['permitir', translate('ui.autonomy.segAlone')],
                    ['perguntar', translate('ui.autonomy.segAsk')],
                    ['negar', translate('ui.autonomy.segNever')],
                  ] as const
                ).map(([d, label]) => (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={v === d}
                    className={`${v === d ? 'sel' : ''} ${d ? `seg-${d}` : ''}`}
                    onClick={() => put(c.id, d)}
                  >
                    {label}
                  </button>
                ))}
              </fieldset>
            </li>
          )
        })}
      </ul>
      {!categories && tools.length > 0 && (
        <div className="regras-ferramentas">
          <p className="secao-titulo">{translate('ui.autonomy.specificTools')}</p>
          {tools.map((r) => (
            <span key={r.alvo} className={`pilula ef-${r.decisao}`}>
              <code>{r.alvo.slice('ferramenta:'.length)}</code> {LABEL[r.decisao]}
              {!disabled && (
                <button
                  type="button"
                  className="botao-icone"
                  aria-label={translate('ui.autonomy.removeRule')}
                  onClick={() =>
                    onChange({ ...policy, regras: policy.regras.filter((x) => x.alvo !== r.alvo) })
                  }
                >
                  <Icon name="x" size={12} />
                </button>
              )}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

export function Temporary({
  policy,
  onChange,
  ceiling,
  disabled,
  onlyRead,
}: {
  policy: AutonomyPolicy
  onChange: (p: AutonomyPolicy) => void
  ceiling?: AutonomyMode
  disabled?: boolean
  onlyRead?: boolean
}) {
  const now = Date.now()
  const active = policy.temporario && policy.temporario.ate > now ? policy.temporario : null
  const dayEnd = new Date()
  dayEnd.setHours(23, 59, 0, 0)
  const mode: AutonomyMode = ceiling && modeOrder(ceiling) < modeOrder('autonomo') ? ceiling : 'autonomo'
  const put = (until: number) => onChange({ ...policy, temporario: { modo: mode, ate: until } })
  return (
    <div className="temporario">
      {active ? (
        <>
          <span className="pilula ef-permitir">
            <Icon name="relogio" size={12} />{' '}
            {translate('ui.autonomy.until', {
              mode: modeName(active.modo),
              time: new Date(active.ate).toLocaleTimeString(screenLocale(), {
                hour: '2-digit',
                minute: '2-digit',
              }),
            })}
          </span>
          {!onlyRead && (
            <button
              type="button"
              className="link-botao pequeno"
              disabled={disabled}
              onClick={() => onChange({ ...policy, temporario: null })}
            >
              {translate('ui.autonomy.backToNormal')}
            </button>
          )}
        </>
      ) : (
        <>
          <span className="discreto pequeno">
            {translate('ui.autonomy.allowFor', { mode: modeName(mode).toLowerCase() })}
          </span>
          <button type="button" className="pilula" disabled={disabled} onClick={() => put(now + 3_600_000)}>
            {translate('ui.autonomy.oneHour')}
          </button>
          <button
            type="button"
            className="pilula"
            disabled={disabled}
            onClick={() => put(now + 4 * 3_600_000)}
          >
            {translate('ui.autonomy.fourHours')}
          </button>
          <button type="button" className="pilula" disabled={disabled} onClick={() => put(dayEnd.getTime())}>
            {translate('ui.autonomy.endOfDay')}
          </button>
        </>
      )}
    </div>
  )
}

export function inheritance(ws: WorkspacePolicy, department?: Department | null) {
  const ofDepartment = department ? modeOf(department.autonomia) : null
  const mode = ofDepartment ?? modeOf(ws) ?? 'arriscado'
  const from = ofDepartment
    ? translate('ui.autonomy.fromSector', { name: department?.nome ?? '' })
    : translate('ui.autonomy.fromWorkspace')
  const rules = [
    ...ws.regras.map((r) => ({ ...r, de: translate('ui.autonomy.workspace') })),
    ...(department?.autonomia.regras ?? []).map((r) => ({
      ...r,
      de: translate('ui.autonomy.sector', { name: department?.nome ?? '' }),
    })),
  ]
  return { modo: mode, de: from, regras: rules }
}
