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
import { Icone } from './Icone'

const EXEMPLO: Record<ActionCategory, Pick<Action, 'risco' | 'nivel'>> = {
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

const textoDoExemplo = (c: ActionCategory) => translate(`ui.autonomy.example.${c}`)

export const camadasDoAgente = (a: Agent, ws: Workspace, setores: Department[]): AutonomyLayers => {
  const s = setores.find((x) => x.id === a.setorId)
  return {
    workspace: ws.ajustes.autonomia,
    setor: s ? { nome: s.nome, politica: s.autonomia } : null,
    agente: { nome: a.nome, politica: a.autonomia, sempreAprovado: a.sempreAprovado },
  }
}

export const decideCategoria = (c: ActionCategory, camadas: AutonomyLayers) =>
  decide({ ferramenta: `exemplo:${c}`, categoria: c, ...EXEMPLO[c] }, camadas)

const ROTULO: Record<ActionDecision, string> = {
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
const ICONE: Record<ActionDecision, string> = { permitir: 'ok', perguntar: 'cadeado', negar: 'x' }

export function Efeito({ camadas, compacto }: { camadas: AutonomyLayers; compacto?: boolean }) {
  const linhas = CATEGORIES.map((c) => ({ c, v: decideCategoria(c.id, camadas) }))
  const conta = (d: ActionDecision) => linhas.filter((l) => l.v.decisao === d).length
  return (
    <div className={`efeito ${compacto ? 'compacto' : ''}`}>
      <p className="efeito-placar">
        <span className="ef-permitir">{translate('ui.autonomy.alone', { n: conta('permitir') })}</span>
        <span className="ef-perguntar">{translate('ui.autonomy.withOk', { n: conta('perguntar') })}</span>
        {conta('negar') > 0 && (
          <span className="ef-negar">{translate('ui.autonomy.never', { n: conta('negar') })}</span>
        )}
      </p>
      <ul>
        {linhas.map(({ c, v }) => (
          <li key={c.id} title={v.motivo}>
            <span className={`ef-${v.decisao}`}>
              <Icone nome={ICONE[v.decisao]} tamanho={12} />
            </span>
            <span className="efeito-nome">{compacto ? c.nome : textoDoExemplo(c.id)}</span>
            <span className="espaco" />
            <span className={`efeito-decisao ef-${v.decisao}`}>{ROTULO[v.decisao]}</span>
            {!compacto && <span className="efeito-motivo">{v.motivo}</span>}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function EscolheModo({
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
        const acima = teto !== undefined && modeOrder(m.id) > modeOrder(teto)
        return (
          <button
            key={m.id}
            type="button"
            aria-pressed={valor === m.id}
            className={`modo modo-${m.id} ${valor === m.id ? 'sel' : ''}`}
            disabled={desativado || acima}
            title={acima ? translate('ui.autonomy.aboveCapLong') : m.descricao}
            onClick={() => muda(m.id)}
          >
            <span className="modo-barras" aria-hidden="true">
              {[0, 1, 2, 3].map((i) => (
                <i key={i} className={i <= modeOrder(m.id) ? 'cheia' : ''} />
              ))}
            </span>
            <span className="modo-nome">{m.nome}</span>
            <span className="modo-sub">{acima ? translate('ui.autonomy.aboveCap') : m.curto}</span>
          </button>
        )
      })}
    </fieldset>
  )
}

export function Regras({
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
  const valor = (c: ActionCategory) => politica.regras.find((r) => r.alvo === `cat:${c}`)?.decisao ?? ''
  const poe = (c: ActionCategory, d: ActionDecision | '') =>
    muda({
      ...politica,
      regras: [
        ...politica.regras.filter((r) => r.alvo !== `cat:${c}`),
        ...(d ? [{ alvo: `cat:${c}` as const, decisao: d }] : []),
      ],
    })
  const ferramentas = politica.regras.filter((r) => r.alvo.startsWith('ferramenta:'))
  return (
    <div className="regras-auto">
      <ul>
        {CATEGORIES.filter((c) => !categorias || categorias.includes(c.id)).map((c) => {
          const v = valor(c.id)
          const cima = herdadas?.find((h) => h.alvo === `cat:${c.id}`)
          return (
            <li key={c.id}>
              <span className="regra-textos">
                <span className="regra-nome">
                  {c.nome}
                  {c.sensivel && <span className="regra-sensivel">{translate('ui.autonomy.sensitive')}</span>}
                </span>
                <span className="regra-desc">
                  {c.descricao}
                  {cima && (
                    <span className={`regra-cima ef-${cima.decisao}`}>
                      {' '}
                      · {cima.de}: {ROTULO[cima.decisao]}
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
                ).map(([d, rotulo]) => (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={v === d}
                    className={`${v === d ? 'sel' : ''} ${d ? `seg-${d}` : ''}`}
                    onClick={() => poe(c.id, d)}
                  >
                    {rotulo}
                  </button>
                ))}
              </fieldset>
            </li>
          )
        })}
      </ul>
      {!categorias && ferramentas.length > 0 && (
        <div className="regras-ferramentas">
          <p className="secao-titulo">{translate('ui.autonomy.specificTools')}</p>
          {ferramentas.map((r) => (
            <span key={r.alvo} className={`pilula ef-${r.decisao}`}>
              <code>{r.alvo.slice('ferramenta:'.length)}</code> {ROTULO[r.decisao]}
              {!desativado && (
                <button
                  type="button"
                  className="botao-icone"
                  aria-label={translate('ui.autonomy.removeRule')}
                  onClick={() =>
                    muda({ ...politica, regras: politica.regras.filter((x) => x.alvo !== r.alvo) })
                  }
                >
                  <Icone nome="x" tamanho={12} />
                </button>
              )}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

export function Temporario({
  politica,
  muda,
  teto,
  desativado,
}: {
  politica: AutonomyPolicy
  muda: (p: AutonomyPolicy) => void
  teto?: AutonomyMode
  desativado?: boolean
}) {
  const agora = Date.now()
  const ativo = politica.temporario && politica.temporario.ate > agora ? politica.temporario : null
  const fimDoDia = new Date()
  fimDoDia.setHours(23, 59, 0, 0)
  const modo: AutonomyMode = teto && modeOrder(teto) < modeOrder('autonomo') ? teto : 'autonomo'
  const poe = (ate: number) => muda({ ...politica, temporario: { modo, ate } })
  return (
    <div className="temporario">
      {ativo ? (
        <>
          <span className="pilula ef-permitir">
            <Icone nome="relogio" tamanho={12} />{' '}
            {translate('ui.autonomy.until', {
              mode: modeName(ativo.modo),
              time: new Date(ativo.ate).toLocaleTimeString(screenLocale(), {
                hour: '2-digit',
                minute: '2-digit',
              }),
            })}
          </span>
          <button
            type="button"
            className="link-botao pequeno"
            disabled={desativado}
            onClick={() => muda({ ...politica, temporario: null })}
          >
            {translate('ui.autonomy.backToNormal')}
          </button>
        </>
      ) : (
        <>
          <span className="discreto pequeno">
            {translate('ui.autonomy.allowFor', { mode: modeName(modo).toLowerCase() })}
          </span>
          <button
            type="button"
            className="pilula"
            disabled={desativado}
            onClick={() => poe(agora + 3_600_000)}
          >
            {translate('ui.autonomy.oneHour')}
          </button>
          <button
            type="button"
            className="pilula"
            disabled={desativado}
            onClick={() => poe(agora + 4 * 3_600_000)}
          >
            {translate('ui.autonomy.fourHours')}
          </button>
          <button
            type="button"
            className="pilula"
            disabled={desativado}
            onClick={() => poe(fimDoDia.getTime())}
          >
            {translate('ui.autonomy.endOfDay')}
          </button>
        </>
      )}
    </div>
  )
}

export function heranca(ws: WorkspacePolicy, setor?: Department | null) {
  const doSetor = setor ? modeOf(setor.autonomia) : null
  const modo = doSetor ?? modeOf(ws) ?? 'arriscado'
  const de = doSetor
    ? translate('ui.autonomy.fromSector', { name: setor?.nome ?? '' })
    : translate('ui.autonomy.fromWorkspace')
  const regras = [
    ...ws.regras.map((r) => ({ ...r, de: translate('ui.autonomy.workspace') })),
    ...(setor?.autonomia.regras ?? []).map((r) => ({
      ...r,
      de: translate('ui.autonomy.sector', { name: setor?.nome ?? '' }),
    })),
  ]
  return { modo, de, regras }
}
