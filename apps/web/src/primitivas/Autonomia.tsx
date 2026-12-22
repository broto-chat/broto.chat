import {
  type Acao,
  type Agente,
  CATEGORIAS,
  type CamadasAutonomia,
  type CategoriaAcao,
  type DecisaoAcao,
  decide,
  localeDaTela,
  MODOS,
  type ModoAutonomia,
  modoDa,
  nomeModo,
  ordemModo,
  type PoliticaAutonomia,
  type PoliticaWorkspace,
  type Setor,
  traduz,
  type Workspace,
} from '@broto/tipos'
import { Icone } from './Icone'

const EXEMPLO: Record<CategoriaAcao, Pick<Acao, 'risco' | 'nivel'>> = {
  dinheiro: { risco: 'alto', nivel: 'escrever' },
  mensagens: { risco: 'medio', nivel: 'escrever' },
  apagar: { risco: 'alto', nivel: 'escrever' },
  segredos: { risco: 'medio', nivel: 'escrever' },
  comandos: { risco: 'alto', nivel: 'escrever' },
  computador: { risco: 'medio', nivel: 'escrever' },
  internet: { risco: 'baixo', nivel: 'ler' },
  apps: { risco: 'medio', nivel: 'escrever' },
  agentes: { risco: 'baixo', nivel: 'escrever' },
  arquivos: { risco: 'baixo', nivel: 'escrever' },
  tarefas: { risco: 'baixo', nivel: 'escrever' },
  conhecimento: { risco: 'baixo', nivel: 'escrever' },
  gestao: { risco: 'alto', nivel: 'escrever' },
}

const textoDoExemplo = (c: CategoriaAcao) => traduz(`ui.autonomy.example.${c}`)

export const camadasDoAgente = (a: Agente, ws: Workspace, setores: Setor[]): CamadasAutonomia => {
  const s = setores.find((x) => x.id === a.setorId)
  return {
    workspace: ws.ajustes.autonomia,
    setor: s ? { nome: s.nome, politica: s.autonomia } : null,
    agente: { nome: a.nome, politica: a.autonomia, sempreAprovado: a.sempreAprovado },
  }
}

export const decideCategoria = (c: CategoriaAcao, camadas: CamadasAutonomia) =>
  decide({ ferramenta: `exemplo:${c}`, categoria: c, ...EXEMPLO[c] }, camadas)

const ROTULO: Record<DecisaoAcao, string> = {
  get permitir() {
    return traduz('ui.autonomy.allow')
  },
  get perguntar() {
    return traduz('ui.autonomy.ask')
  },
  get negar() {
    return traduz('ui.autonomy.deny')
  },
}
const ICONE: Record<DecisaoAcao, string> = { permitir: 'ok', perguntar: 'cadeado', negar: 'x' }

export function Efeito({ camadas, compacto }: { camadas: CamadasAutonomia; compacto?: boolean }) {
  const linhas = CATEGORIAS.map((c) => ({ c, v: decideCategoria(c.id, camadas) }))
  const conta = (d: DecisaoAcao) => linhas.filter((l) => l.v.decisao === d).length
  return (
    <div className={`efeito ${compacto ? 'compacto' : ''}`}>
      <p className="efeito-placar">
        <span className="ef-permitir">{traduz('ui.autonomy.alone', { n: conta('permitir') })}</span>
        <span className="ef-perguntar">{traduz('ui.autonomy.withOk', { n: conta('perguntar') })}</span>
        {conta('negar') > 0 && (
          <span className="ef-negar">{traduz('ui.autonomy.never', { n: conta('negar') })}</span>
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
  valor: ModoAutonomia | null
  muda: (m: ModoAutonomia | null) => void
  herdado?: { modo: ModoAutonomia; de: string } | null
  teto?: ModoAutonomia
  desativado?: boolean
}) {
  return (
    <fieldset className="modos" aria-label={traduz('ui.autonomy.mode')}>
      {herdado !== undefined && (
        <button
          type="button"
          aria-pressed={valor === null}
          className={`modo ${valor === null ? 'sel' : ''}`}
          disabled={desativado}
          onClick={() => muda(null)}
        >
          <span className="modo-nome">{traduz('ui.autonomy.inherit')}</span>
          <span className="modo-sub">
            {herdado
              ? traduz('ui.autonomy.inherited', { mode: nomeModo(herdado.modo), from: herdado.de })
              : traduz('ui.autonomy.fromWorkspace')}
          </span>
        </button>
      )}
      {MODOS.map((m) => {
        const acima = teto !== undefined && ordemModo(m.id) > ordemModo(teto)
        return (
          <button
            key={m.id}
            type="button"
            aria-pressed={valor === m.id}
            className={`modo modo-${m.id} ${valor === m.id ? 'sel' : ''}`}
            disabled={desativado || acima}
            title={acima ? traduz('ui.autonomy.aboveCapLong') : m.descricao}
            onClick={() => muda(m.id)}
          >
            <span className="modo-barras" aria-hidden="true">
              {[0, 1, 2, 3].map((i) => (
                <i key={i} className={i <= ordemModo(m.id) ? 'cheia' : ''} />
              ))}
            </span>
            <span className="modo-nome">{m.nome}</span>
            <span className="modo-sub">{acima ? traduz('ui.autonomy.aboveCap') : m.curto}</span>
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
}: {
  politica: PoliticaAutonomia
  muda: (p: PoliticaAutonomia) => void
  herdadas?: { alvo: string; decisao: DecisaoAcao; de: string }[]
  desativado?: boolean
}) {
  const valor = (c: CategoriaAcao) => politica.regras.find((r) => r.alvo === `cat:${c}`)?.decisao ?? ''
  const poe = (c: CategoriaAcao, d: DecisaoAcao | '') =>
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
        {CATEGORIAS.map((c) => {
          const v = valor(c.id)
          const cima = herdadas?.find((h) => h.alvo === `cat:${c.id}`)
          return (
            <li key={c.id}>
              <span className="regra-textos">
                <span className="regra-nome">
                  {c.nome}
                  {c.sensivel && <span className="regra-sensivel">{traduz('ui.autonomy.sensitive')}</span>}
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
                aria-label={traduz('ui.autonomy.ruleFor', { name: c.nome })}
                disabled={desativado}
              >
                {(
                  [
                    ['', traduz('ui.autonomy.byMode')],
                    ['permitir', traduz('ui.autonomy.segAlone')],
                    ['perguntar', traduz('ui.autonomy.segAsk')],
                    ['negar', traduz('ui.autonomy.segNever')],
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
      {ferramentas.length > 0 && (
        <div className="regras-ferramentas">
          <p className="secao-titulo">{traduz('ui.autonomy.specificTools')}</p>
          {ferramentas.map((r) => (
            <span key={r.alvo} className={`pilula ef-${r.decisao}`}>
              <code>{r.alvo.slice('ferramenta:'.length)}</code> {ROTULO[r.decisao]}
              {!desativado && (
                <button
                  type="button"
                  className="botao-icone"
                  aria-label={traduz('ui.autonomy.removeRule')}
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
  politica: PoliticaAutonomia
  muda: (p: PoliticaAutonomia) => void
  teto?: ModoAutonomia
  desativado?: boolean
}) {
  const agora = Date.now()
  const ativo = politica.temporario && politica.temporario.ate > agora ? politica.temporario : null
  const fimDoDia = new Date()
  fimDoDia.setHours(23, 59, 0, 0)
  const modo: ModoAutonomia = teto && ordemModo(teto) < ordemModo('autonomo') ? teto : 'autonomo'
  const poe = (ate: number) => muda({ ...politica, temporario: { modo, ate } })
  return (
    <div className="temporario">
      {ativo ? (
        <>
          <span className="pilula ef-permitir">
            <Icone nome="relogio" tamanho={12} />{' '}
            {traduz('ui.autonomy.until', {
              mode: nomeModo(ativo.modo),
              time: new Date(ativo.ate).toLocaleTimeString(localeDaTela(), {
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
            {traduz('ui.autonomy.backToNormal')}
          </button>
        </>
      ) : (
        <>
          <span className="discreto pequeno">
            {traduz('ui.autonomy.allowFor', { mode: nomeModo(modo).toLowerCase() })}
          </span>
          <button
            type="button"
            className="pilula"
            disabled={desativado}
            onClick={() => poe(agora + 3_600_000)}
          >
            {traduz('ui.autonomy.oneHour')}
          </button>
          <button
            type="button"
            className="pilula"
            disabled={desativado}
            onClick={() => poe(agora + 4 * 3_600_000)}
          >
            {traduz('ui.autonomy.fourHours')}
          </button>
          <button
            type="button"
            className="pilula"
            disabled={desativado}
            onClick={() => poe(fimDoDia.getTime())}
          >
            {traduz('ui.autonomy.endOfDay')}
          </button>
        </>
      )}
    </div>
  )
}

export function heranca(ws: PoliticaWorkspace, setor?: Setor | null) {
  const doSetor = setor ? modoDa(setor.autonomia) : null
  const modo = doSetor ?? modoDa(ws) ?? 'arriscado'
  const de = doSetor
    ? traduz('ui.autonomy.fromSector', { name: setor?.nome ?? '' })
    : traduz('ui.autonomy.fromWorkspace')
  const regras = [
    ...ws.regras.map((r) => ({ ...r, de: traduz('ui.autonomy.workspace') })),
    ...(setor?.autonomia.regras ?? []).map((r) => ({
      ...r,
      de: traduz('ui.autonomy.sector', { name: setor?.nome ?? '' }),
    })),
  ]
  return { modo, de, regras }
}
