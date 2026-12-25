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
  dinheiro: { risco: 'high', nivel: 'escrever' },
  mensagens: { risco: 'medium', nivel: 'escrever' },
  apagar: { risco: 'high', nivel: 'escrever' },
  segredos: { risco: 'medium', nivel: 'escrever' },
  comandos: { risco: 'high', nivel: 'escrever' },
  computador: { risco: 'medium', nivel: 'escrever' },
  internet: { risco: 'low', nivel: 'ler' },
  apps: { risco: 'medium', nivel: 'escrever' },
  agentes: { risco: 'low', nivel: 'escrever' },
  arquivos: { risco: 'low', nivel: 'escrever' },
  tarefas: { risco: 'low', nivel: 'escrever' },
  conhecimento: { risco: 'low', nivel: 'escrever' },
  gestao: { risco: 'high', nivel: 'escrever' },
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

export function Effect({ camadas, compacto }: { camadas: AutonomyLayers; compacto?: boolean }) {
  const lines = CATEGORIES.map((c) => ({ c, v: decideCategory(c.id, camadas) }))
  const account = (d: ActionDecision) => lines.filter((l) => l.v.decisao === d).length
  return (
    <div className={`efeito ${compacto ? 'compacto' : ''}`}>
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
              <Icon nome={ICON[v.decisao]} tamanho={12} />
            </span>
            <span className="efeito-nome">{compacto ? c.nome : exampleText(c.id)}</span>
            <span className="espaco" />
            <span className={`efeito-decisao ef-${v.decisao}`}>{LABEL[v.decisao]}</span>
            {!compacto && <span className="efeito-motivo">{v.motivo}</span>}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function ChooseMode({
  valor,
  muda,
  herdado,
  teto,
  desativado,
}: {
  valor: AutonomyMode | null
  muda: (m: AutonomyMode | null) => void
  herdado?: { modo: AutonomyMode; de: string } | null
  teto?: AutonomyMode
  desativado?: boolean
}) {
  return (
    <fieldset className="modos" aria-label={translate('ui.autonomy.mode')}>
      {herdado !== undefined && (
        <button
          type="button"
          aria-pressed={valor === null}
          className={`modo ${valor === null ? 'sel' : ''}`}
          disabled={desativado}
          onClick={() => muda(null)}
        >
          <span className="modo-nome">{translate('ui.autonomy.inherit')}</span>
          <span className="modo-sub">
            {herdado
              ? translate('ui.autonomy.inherited', { mode: modeName(herdado.modo), from: herdado.de })
              : translate('ui.autonomy.fromWorkspace')}
          </span>
        </button>
      )}
      {MODES.map((m) => {
        const above = teto !== undefined && modeOrder(m.id) > modeOrder(teto)
        return (
          <button
            key={m.id}
            type="button"
            aria-pressed={valor === m.id}
            className={`modo modo-${m.id} ${valor === m.id ? 'sel' : ''}`}
            disabled={desativado || above}
            title={above ? translate('ui.autonomy.aboveCapLong') : m.descricao}
            onClick={() => muda(m.id)}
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
  politica,
  muda,
  herdadas,
  desativado,
  categorias,
}: {
  politica: AutonomyPolicy
  muda: (p: AutonomyPolicy) => void
  categorias?: readonly ActionCategory[]
  herdadas?: { alvo: string; decisao: ActionDecision; de: string }[]
  desativado?: boolean
}) {
  const value = (c: ActionCategory) => politica.regras.find((r) => r.alvo === `cat:${c}`)?.decisao ?? ''
  const put = (c: ActionCategory, d: ActionDecision | '') =>
    muda({
      ...politica,
      regras: [
        ...politica.regras.filter((r) => r.alvo !== `cat:${c}`),
        ...(d ? [{ alvo: `cat:${c}` as const, decisao: d }] : []),
      ],
    })
  const tools = politica.regras.filter((r) => r.alvo.startsWith('ferramenta:'))
  return (
    <div className="regras-auto">
      <ul>
        {CATEGORIES.filter((c) => !categorias || categorias.includes(c.id)).map((c) => {
          const v = value(c.id)
          const up = herdadas?.find((h) => h.alvo === `cat:${c.id}`)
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
                disabled={desativado}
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
      {!categorias && tools.length > 0 && (
        <div className="regras-ferramentas">
          <p className="secao-titulo">{translate('ui.autonomy.specificTools')}</p>
          {tools.map((r) => (
            <span key={r.alvo} className={`pilula ef-${r.decisao}`}>
              <code>{r.alvo.slice('ferramenta:'.length)}</code> {LABEL[r.decisao]}
              {!desativado && (
                <button
                  type="button"
                  className="botao-icone"
                  aria-label={translate('ui.autonomy.removeRule')}
                  onClick={() =>
                    muda({ ...politica, regras: politica.regras.filter((x) => x.alvo !== r.alvo) })
                  }
                >
                  <Icon nome="x" tamanho={12} />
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
  politica,
  muda,
  teto,
  desativado,
  somenteLer,
}: {
  politica: AutonomyPolicy
  muda: (p: AutonomyPolicy) => void
  teto?: AutonomyMode
  desativado?: boolean
  somenteLer?: boolean
}) {
  const now = Date.now()
  const active = politica.temporario && politica.temporario.ate > now ? politica.temporario : null
  const dayEnd = new Date()
  dayEnd.setHours(23, 59, 0, 0)
  const mode: AutonomyMode = teto && modeOrder(teto) < modeOrder('autonomo') ? teto : 'autonomo'
  const put = (until: number) => muda({ ...politica, temporario: { modo: mode, ate: until } })
  return (
    <div className="temporario">
      {active ? (
        <>
          <span className="pilula ef-permitir">
            <Icon nome="relogio" tamanho={12} />{' '}
            {translate('ui.autonomy.until', {
              mode: modeName(active.modo),
              time: new Date(active.ate).toLocaleTimeString(screenLocale(), {
                hour: '2-digit',
                minute: '2-digit',
              }),
            })}
          </span>
          {!somenteLer && (
            <button
              type="button"
              className="link-botao pequeno"
              disabled={desativado}
              onClick={() => muda({ ...politica, temporario: null })}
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
          <button type="button" className="pilula" disabled={desativado} onClick={() => put(now + 3_600_000)}>
            {translate('ui.autonomy.oneHour')}
          </button>
          <button
            type="button"
            className="pilula"
            disabled={desativado}
            onClick={() => put(now + 4 * 3_600_000)}
          >
            {translate('ui.autonomy.fourHours')}
          </button>
          <button
            type="button"
            className="pilula"
            disabled={desativado}
            onClick={() => put(dayEnd.getTime())}
          >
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
