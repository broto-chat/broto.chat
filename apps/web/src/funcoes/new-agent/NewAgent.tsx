import { brotoColor } from '@broto/tokens'
import {
  type Agent,
  BROTO_COLORS,
  BROTO_HATS,
  type BrotoHat,
  drawBroto,
  HAT_NAME,
  modeName,
  type Provider,
  suggestNames,
  workspacePolicyOf,
} from '@broto/types'
import { type FormEvent, useRef, useState } from 'react'
import { api, type Providers } from '../../cliente/api'
import { go } from '../../cliente/route'
import { useEstado } from '../../cliente/store'
import { MODELS } from '../../comum/agentModels'
import { type Key, useT } from '../../comum/i18n'
import { modelName } from '../../comum/Model'
import { useLoad } from '../../ganchos/load'
import { Broto, react } from '../../primitivas/Broto'
import { Segmented } from '../../primitivas/base'
import { Choice } from '../../primitivas/Choice'
import { Icon } from '../../primitivas/Icon'
import { departmentOptions } from '../../primitivas/People'
import { howItStarts } from './howItStarts'

const CLUES: [RegExp, Key, Key][] = [
  [/pesquis|research|analis/i, 'newAgent.hint.research.role', 'newAgent.hint.research.text'],
  [/dev|c[oó]dig|program|engenh/i, 'newAgent.hint.dev.role', 'newAgent.hint.dev.text'],
  [/vend|sales|comercial/i, 'newAgent.hint.sales.role', 'newAgent.hint.sales.text'],
  [
    /suporte|atendi|cliente|sac|support|customer/i,
    'newAgent.hint.support.role',
    'newAgent.hint.support.text',
  ],
  [/finan|custo|conta|grana|cost/i, 'newAgent.hint.finance.role', 'newAgent.hint.finance.text'],
  [/\bqa\b|teste|qualidade|quality/i, 'newAgent.hint.qa.role', 'newAgent.hint.qa.text'],
  [/e-?mail|inbox|caixa/i, 'newAgent.hint.email.role', 'newAgent.hint.email.text'],
  [/conte[uú]do|redat|post|social|blog|content/i, 'newAgent.hint.content.role', 'newAgent.hint.content.text'],
  [
    /agenda|secret|assistente|assistant|chief|chefe/i,
    'newAgent.hint.assistant.role',
    'newAgent.hint.assistant.text',
  ],
]

const NOT_AN_AGENT = 'nao-e-agente'

export function NewAgent({ modeloInicial }: { modeloInicial?: string | undefined }) {
  const { t } = useT()
  const textOf = (key: Key | null) => (key ? t(key) : '')
  const ws = useEstado((e) => e.ws) as string
  const panel = useEstado((e) => e.painel)
  const used = new Set(panel?.agentes.map((a) => a.nome.toLowerCase()))
  const [suggestions] = useState(() => suggestNames([...used], 4, Math.random))
  const ofTeam = () =>
    (panel?.agentes ?? []).map((a) => ({
      nome: a.nome,
      cor: a.cor,
      chapeu: a.chapeu,
      expressao: a.expressao,
    }))
  const [sorteio] = useState(() => drawBroto(ofTeam()))
  const initial = modeloInicial ? MODELS.find((m) => m.id === modeloInicial) : undefined
  const [model, setModel] = useState(initial?.id ?? 'zero')
  const [clue, setClue] = useState('')
  const nameField = useRef<HTMLInputElement>(null)
  const [missName, setMissName] = useState(false)
  const [nome, setName] = useState(
    initial?.nome && !used.has(initial.nome.toLowerCase()) ? initial.nome : initial ? '' : sorteio.nome,
  )
  const [drawnName, setDrawnName] = useState(initial ? '' : sorteio.nome)
  const [fn, setFunction] = useState(textOf(initial?.funcao ?? null))
  const [color, setColor] = useState<string>(initial?.cor ?? sorteio.cor)
  const [hat, setHat] = useState<BrotoHat>(sorteio.chapeu)
  const [expression, setExpression] = useState<string>(sorteio.expressao)
  const sorteia = () => {
    const s = drawBroto([
      ...ofTeam(),
      { nome: nome || drawnName, cor: color, chapeu: hat, expressao: expression },
    ])
    if (!nome.trim() || nome === drawnName) {
      setName(s.nome)
      setDrawnName(s.nome)
    }
    setColor(s.cor)
    setHat(s.chapeu)
    setExpression(s.expressao)
    react('previa-novo', 'swirl')
  }
  const [details, setDetails] = useState(false)
  const [imported, setImported] = useState<Partial<Agent> | null>(null)
  const [departmentId, setDepartmentId] = useState('')
  const [instructions, setInstructions] = useState(textOf(initial?.instrucoes ?? null))
  const [auto, setAuto] = useState<{ provedor: Provider; modelo: string }>({
    provedor: 'demo',
    modelo: 'demo',
  })
  const [escolhida, setEscolhida] = useState<{ provedor: Provider; modelo: string } | null>(null)
  const { provedor, modelo: aiModel } = escolhida ?? auto
  const [provider, setProvider] = useState<Providers | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const defaultValue = panel?.workspace.ajustes.cerebroPadrao
  useLoad(() => {
    api.provedores(ws).then((p) => {
      setProvider(p)
      const hasAnthropic = p.segredos.some(
        (s) => s.nome === 'ANTHROPIC_API_KEY' && (s.guardado || s.noAmbiente),
      )
      if (defaultValue) setAuto({ provedor: defaultValue.provedor, modelo: defaultValue.modelo })
      else if (hasAnthropic) setAuto({ provedor: 'anthropic', modelo: 'claude-sonnet-5-5' })
      else if (p.ollama.ligado && p.ollama.modelos[0])
        setAuto({ provedor: 'ollama', modelo: p.ollama.modelos[0] })
    })
  }, [ws])

  const choose = (id: string) => {
    const m = MODELS.find((x) => x.id === id)
    if (!m) return
    setModel(id)
    setName(m.nome ? (used.has(m.nome.toLowerCase()) ? '' : m.nome) : drawnName)
    setFunction(textOf(m.funcao))
    setColor(m.cor)
    setInstructions(textOf(m.instrucoes))
    react('previa-novo', 'swirl')
  }

  const modelsOf = (p: Provider) =>
    p === 'ollama'
      ? provider?.ollama.modelos.length
        ? provider.ollama.modelos
        : ['llama3.2']
      : (panel?.provedores.find((x) => x.id === p)?.modelos ?? [])

  const how = howItStarts(
    panel?.grupos ?? [],
    imported?.acessos ?? MODELS.find((x) => x.id === model)?.acessos,
  )
  const nameMode = modeName(workspacePolicyOf(panel?.workspace.ajustes.autonomia).modo).toLowerCase()

  const create = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (!nome.trim()) {
      setMissName(true)
      nameField.current?.focus()
      return
    }
    setBusy(true)
    try {
      const m = MODELS.find((x) => x.id === model)
      const r = await api.criaAgente(ws, {
        ...imported,
        nome,
        funcao: fn,
        cor: color,
        chapeu: hat,
        expressao: expression,
        instrucoes: instructions,
        provedor,
        modelo: aiModel,
        ...(departmentId ? { setorId: departmentId } : {}),
        ...(m?.acessos && panel
          ? { acessos: { ...Object.fromEntries(panel.grupos.map((g) => [g.id, g.padrao])), ...m.acessos } }
          : {}),
      })
      go(`/w/${ws}/c/${r.conversaId}`)
    } catch (x) {
      setError((x as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const importing = async (f: File) => {
    setError('')
    try {
      const d = JSON.parse(await f.text()) as Partial<Agent> & { formato?: string }
      if (d.formato !== 'broto.chat/agente/1' || typeof d.nome !== 'string') throw new Error(NOT_AN_AGENT)
      setModel('zero')
      setName(used.has(d.nome.toLowerCase()) ? `${d.nome} 2` : d.nome)
      setFunction(d.funcao ?? '')
      setInstructions(d.instrucoes ?? '')
      if (d.cor && (BROTO_COLORS as readonly string[]).includes(d.cor)) setColor(d.cor)
      if (d.expressao) setExpression(d.expressao)
      if (d.provedor && d.modelo) {
        setEscolhida({ provedor: d.provedor, modelo: d.modelo })
      }
      setImported({
        ...(d.acessos ? { acessos: d.acessos } : {}),
        ...(d.esforco ? { esforco: d.esforco } : {}),
        ...(d.reserva !== undefined ? { reserva: d.reserva } : {}),
        ...(d.sitesLiberados !== undefined ? { sitesLiberados: d.sitesLiberados } : {}),
        ...(d.limiteMensal !== undefined ? { limiteMensal: d.limiteMensal } : {}),
      })
      react('previa-novo', 'heureux')
    } catch (x) {
      setError(
        (x as Error).message === NOT_AN_AGENT
          ? t('newAgent.import.notAgent')
          : t('newAgent.import.unreadable'),
      )
    }
  }

  const about = (p: Provider) =>
    p === 'ollama' && provider && !provider.ollama.ligado
      ? t('newAgent.provider.off')
      : p === 'claude-code' && provider && !provider.claudeCode.instalado
        ? t('newAgent.provider.notInstalled')
        : undefined
  const modelOptions = [
    { valor: '', rotulo: t('newAgent.best'), marca: <Icon nome="chip" tamanho={14} className="na-ia" /> },
    ...(panel?.provedores ?? []).flatMap((p) =>
      modelsOf(p.id).map((m) => {
        const sub = about(p.id)
        return {
          valor: `${p.id}|${m}`,
          rotulo: modelName(p.id, m),
          grupo: p.nome,
          ...(sub ? { sub } : {}),
        }
      }),
    ),
  ]

  return (
    <div
      className="tm-pagina na"
      style={{ '--cor-agente': brotoColor[color as keyof typeof brotoColor] } as never}
    >
      <header className="tm-topo">
        <button type="button" className="na-volta" onClick={() => go(`/w/${ws}/equipe`)}>
          <Icon nome="esquerda" tamanho={14} />
          {t('newAgent.back')}
        </button>
        <h1>{t('newAgent.title')}</h1>
      </header>
      <div className="tm-rolagem">
        <div className="na-coluna">
          <section className="na-prontos" aria-label={t('newAgent.suggestions')}>
            <div className="na-prontos-topo">
              <span>{t('newAgent.from')}</span>
              <span className="tm-folga" />
              <button type="button" className="tm-link" onClick={() => go(`/w/${ws}/ajustes/time`)}>
                {t('newAgent.bringTeam')}
              </button>
              <label className="tm-btn mini na-importar">
                <Icon nome="download" tamanho={14} />
                {t('newAgent.importJson')}
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) importing(f)
                    e.target.value = ''
                  }}
                />
              </label>
            </div>
            <div className="na-chips">
              {MODELS.filter((m) => m.id !== 'zero').map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={model === m.id}
                  title={textOf(m.instrucoes)}
                  onClick={() => choose(m.id)}
                >
                  <Broto cor={m.cor} tamanho={28} />
                  {textOf(m.funcao)}
                </button>
              ))}
            </div>
          </section>
          <form className="na-form" onSubmit={create}>
            <div className="na-esquerda">
              <div className="na-previa">
                <Broto
                  cor={color}
                  chapeu={hat}
                  expressao={expression}
                  agenteId="previa-novo"
                  tamanho={150}
                  seguir
                  interativo
                  estado={busy ? 'thinking' : 'idle'}
                />
                <button type="button" className="tm-link" onClick={sorteia}>
                  {t('newAgent.shuffle')}
                </button>
              </div>
              <div className="na-campo">
                <span>{t('newAgent.appearance')}</span>
                <fieldset className="na-cores" aria-label={t('newAgent.color')}>
                  {BROTO_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={t(`common.color.${c}`)}
                      title={t(`common.color.${c}`)}
                      aria-pressed={color === c}
                      style={{ background: brotoColor[c as keyof typeof brotoColor] }}
                      onClick={() => {
                        setColor(c)
                        react('previa-novo', 'swirl')
                      }}
                    />
                  ))}
                </fieldset>
                <div>
                  <Segmented
                    rotulo={t('newAgent.hat')}
                    valor={hat}
                    opcoes={BROTO_HATS.map((c) => ({ valor: c, texto: HAT_NAME[c] }))}
                    muda={(c) => {
                      setHat(c)
                      react('previa-novo', 'pulinho')
                    }}
                  />
                </div>
              </div>
            </div>
            <div className="na-campos">
              <label className="na-campo">
                <span id="novo-nome-rotulo">{t('newAgent.name')}</span>
                <input
                  ref={nameField}
                  value={nome}
                  aria-labelledby="novo-nome-rotulo"
                  aria-required="true"
                  aria-invalid={missName || undefined}
                  aria-describedby={missName ? 'novo-nome-erro' : undefined}
                  onChange={(e) => {
                    const v = e.target.value
                    setName(v)
                    if (v.trim()) setMissName(false)
                    if (model !== 'zero') return
                    const p = CLUES.find(([re]) => re.test(v))
                    if (p && (!fn || fn === clue)) {
                      setFunction(t(p[1]))
                      setInstructions(t(p[2]))
                      setClue(t(p[1]))
                    }
                  }}
                  maxLength={40}
                  placeholder={suggestions[0] ?? t('newAgent.name.placeholder')}
                  autoFocus
                />
                {missName && (
                  <span id="novo-nome-erro" className="erro-texto pequeno" role="alert">
                    {t('newAgent.name.missing')}
                  </span>
                )}
                {(!nome.trim() || nome === drawnName) && suggestions.length > 0 && (
                  <span className="sugestoes-nome">
                    {suggestions
                      .filter((n) => n !== nome)
                      .map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => {
                            setName(n)
                            setDrawnName(n)
                          }}
                        >
                          {n}
                        </button>
                      ))}
                  </span>
                )}
              </label>
              <label className="na-campo">
                <span>{t('newAgent.role')}</span>
                <input
                  value={fn}
                  onChange={(e) => setFunction(e.target.value)}
                  maxLength={80}
                  placeholder={t('newAgent.role.placeholder')}
                />
              </label>
              <label className="na-campo">
                <span>{t('newAgent.helps')}</span>
                <textarea
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  rows={3}
                  placeholder={t('newAgent.helps.placeholder')}
                />
              </label>
              {clue && fn === clue && (
                <p className="na-nota">{t('newAgent.hint', { pista: clue.toLowerCase() })}</p>
              )}
              <div className="na-campo">
                <span>{t('newAgent.model')}</span>
                <Choice
                  rotulo={t('newAgent.model')}
                  cheia
                  valor={escolhida ? `${escolhida.provedor}|${escolhida.modelo}` : ''}
                  opcoes={modelOptions}
                  muda={(v) => {
                    const [p, m] = v.split('|')
                    setEscolhida(p && m ? { provedor: p as Provider, modelo: m } : null)
                  }}
                />
              </div>
              {(panel?.setores.length ?? 0) > 0 && (
                <div className="na-campo">
                  <span>{t('newAgent.sector')}</span>
                  <Choice
                    rotulo={t('newAgent.sector')}
                    cheia
                    valor={departmentId}
                    muda={setDepartmentId}
                    opcoes={departmentOptions(panel?.setores ?? [], [
                      { valor: '', rotulo: t('newAgent.noSector') },
                    ])}
                  />
                </div>
              )}
              <p className="na-nota">{t('newAgent.arrivesMode', { modo: nameMode })}</p>
              <button
                type="button"
                className="tm-link sublinhado na-ver"
                aria-expanded={details}
                onClick={() => setDetails((v) => !v)}
              >
                {t('newAgent.seeCan')}
              </button>
              {details && (
                <div className="na-como">
                  {imported && <p>{t('newAgent.accessFromFile')}</p>}
                  <div>
                    <h4>{t('newAgent.canNow')}</h4>
                    <ul>
                      {how.jaPode.map((t) => (
                        <li key={t}>{t}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h4>{t('newAgent.notYet')}</h4>
                    <ul>
                      {how.aindaNao.map((t) => (
                        <li key={t}>{t}</li>
                      ))}
                    </ul>
                  </div>
                  <p>{t('newAgent.neverMore')}</p>
                </div>
              )}
              {imported && <p className="na-nota">{t('newAgent.imported')}</p>}
              {error && (
                <p className="erro-texto" role="alert">
                  {error}
                </p>
              )}
              <div className="na-acoes">
                <button type="button" className="tm-btn quieto" onClick={() => go(`/w/${ws}/equipe`)}>
                  {t('newAgent.cancel')}
                </button>
                <button type="submit" className="tm-btn claro" disabled={busy}>
                  {busy ? t('newAgent.creating') : t('newAgent.create')}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}
