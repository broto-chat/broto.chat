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
import { api, type Provedores } from '../../cliente/api'
import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { type Chave, useT } from '../../comum/i18n'
import { nomeDoModelo } from '../../comum/Modelo'
import { MODELOS } from '../../comum/modelosDeAgente'
import { useCarrega } from '../../ganchos/carga'
import { Broto, reage } from '../../primitivas/Broto'
import { Segmentado } from '../../primitivas/base'
import { Escolha } from '../../primitivas/Escolha'
import { opcoesSetores } from '../../primitivas/Gente'
import { Icone } from '../../primitivas/Icone'
import { comoComeca } from './comoComeca'

const PISTAS: [RegExp, Chave, Chave][] = [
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

const NAO_E_AGENTE = 'nao-e-agente'

export function NovoAgente({ modeloInicial }: { modeloInicial?: string | undefined }) {
  const { t } = useT()
  const textoDe = (chave: Chave | null) => (chave ? t(chave) : '')
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const usados = new Set(painel?.agentes.map((a) => a.nome.toLowerCase()))
  const [sugestoes] = useState(() => suggestNames([...usados], 4, Math.random))
  const doTime = () =>
    (painel?.agentes ?? []).map((a) => ({
      nome: a.nome,
      cor: a.cor,
      chapeu: a.chapeu,
      expressao: a.expressao,
    }))
  const [sorteio] = useState(() => drawBroto(doTime()))
  const inicial = modeloInicial ? MODELOS.find((m) => m.id === modeloInicial) : undefined
  const [modelo, setModelo] = useState(inicial?.id ?? 'zero')
  const [pista, setPista] = useState('')
  const campoNome = useRef<HTMLInputElement>(null)
  const [faltaNome, setFaltaNome] = useState(false)
  const [nome, setNome] = useState(
    inicial?.nome && !usados.has(inicial.nome.toLowerCase()) ? inicial.nome : inicial ? '' : sorteio.nome,
  )
  const [nomeSorteado, setNomeSorteado] = useState(inicial ? '' : sorteio.nome)
  const [funcao, setFuncao] = useState(textoDe(inicial?.funcao ?? null))
  const [cor, setCor] = useState<string>(inicial?.cor ?? sorteio.cor)
  const [chapeu, setChapeu] = useState<BrotoHat>(sorteio.chapeu)
  const [expressao, setExpressao] = useState<string>(sorteio.expressao)
  const sorteia = () => {
    const s = drawBroto([...doTime(), { nome: nome || nomeSorteado, cor, chapeu, expressao }])
    if (!nome.trim() || nome === nomeSorteado) {
      setNome(s.nome)
      setNomeSorteado(s.nome)
    }
    setCor(s.cor)
    setChapeu(s.chapeu)
    setExpressao(s.expressao)
    reage('previa-novo', 'swirl')
  }
  const [detalhes, setDetalhes] = useState(false)
  const [importado, setImportado] = useState<Partial<Agent> | null>(null)
  const [setorId, setSetorId] = useState('')
  const [instrucoes, setInstrucoes] = useState(textoDe(inicial?.instrucoes ?? null))
  const [auto, setAuto] = useState<{ provedor: Provider; modelo: string }>({
    provedor: 'demo',
    modelo: 'demo',
  })
  const [escolhida, setEscolhida] = useState<{ provedor: Provider; modelo: string } | null>(null)
  const { provedor, modelo: modeloIa } = escolhida ?? auto
  const [prov, setProv] = useState<Provedores | null>(null)
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)

  const padrao = painel?.workspace.ajustes.cerebroPadrao
  useCarrega(() => {
    api.provedores(ws).then((p) => {
      setProv(p)
      const temAnthropic = p.segredos.some(
        (s) => s.nome === 'ANTHROPIC_API_KEY' && (s.guardado || s.noAmbiente),
      )
      if (padrao) setAuto({ provedor: padrao.provedor, modelo: padrao.modelo })
      else if (temAnthropic) setAuto({ provedor: 'anthropic', modelo: 'claude-sonnet-5-5' })
      else if (p.ollama.ligado && p.ollama.modelos[0])
        setAuto({ provedor: 'ollama', modelo: p.ollama.modelos[0] })
    })
  }, [ws])

  const escolhe = (id: string) => {
    const m = MODELOS.find((x) => x.id === id)
    if (!m) return
    setModelo(id)
    setNome(m.nome ? (usados.has(m.nome.toLowerCase()) ? '' : m.nome) : nomeSorteado)
    setFuncao(textoDe(m.funcao))
    setCor(m.cor)
    setInstrucoes(textoDe(m.instrucoes))
    reage('previa-novo', 'swirl')
  }

  const modelosDo = (p: Provider) =>
    p === 'ollama'
      ? prov?.ollama.modelos.length
        ? prov.ollama.modelos
        : ['llama3.2']
      : (painel?.provedores.find((x) => x.id === p)?.modelos ?? [])

  const como = comoComeca(
    painel?.grupos ?? [],
    importado?.acessos ?? MODELOS.find((x) => x.id === modelo)?.acessos,
  )
  const modoNome = modeName(workspacePolicyOf(painel?.workspace.ajustes.autonomia).modo).toLowerCase()

  const cria = async (e: FormEvent) => {
    e.preventDefault()
    setErro('')
    if (!nome.trim()) {
      setFaltaNome(true)
      campoNome.current?.focus()
      return
    }
    setOcupado(true)
    try {
      const m = MODELOS.find((x) => x.id === modelo)
      const r = await api.criaAgente(ws, {
        ...importado,
        nome,
        funcao,
        cor,
        chapeu,
        expressao,
        instrucoes,
        provedor,
        modelo: modeloIa,
        ...(setorId ? { setorId } : {}),
        ...(m?.acessos && painel
          ? { acessos: { ...Object.fromEntries(painel.grupos.map((g) => [g.id, g.padrao])), ...m.acessos } }
          : {}),
      })
      vai(`/w/${ws}/c/${r.conversaId}`)
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  const importa = async (f: File) => {
    setErro('')
    try {
      const d = JSON.parse(await f.text()) as Partial<Agent> & { formato?: string }
      if (d.formato !== 'broto.chat/agente/1' || typeof d.nome !== 'string') throw new Error(NAO_E_AGENTE)
      setModelo('zero')
      setNome(usados.has(d.nome.toLowerCase()) ? `${d.nome} 2` : d.nome)
      setFuncao(d.funcao ?? '')
      setInstrucoes(d.instrucoes ?? '')
      if (d.cor && (BROTO_COLORS as readonly string[]).includes(d.cor)) setCor(d.cor)
      if (d.expressao) setExpressao(d.expressao)
      if (d.provedor && d.modelo) {
        setEscolhida({ provedor: d.provedor, modelo: d.modelo })
      }
      setImportado({
        ...(d.acessos ? { acessos: d.acessos } : {}),
        ...(d.esforco ? { esforco: d.esforco } : {}),
        ...(d.reserva !== undefined ? { reserva: d.reserva } : {}),
        ...(d.sitesLiberados !== undefined ? { sitesLiberados: d.sitesLiberados } : {}),
        ...(d.limiteMensal !== undefined ? { limiteMensal: d.limiteMensal } : {}),
      })
      reage('previa-novo', 'heureux')
    } catch (x) {
      setErro(
        (x as Error).message === NAO_E_AGENTE
          ? t('newAgent.import.notAgent')
          : t('newAgent.import.unreadable'),
      )
    }
  }

  const sobre = (p: Provider) =>
    p === 'ollama' && prov && !prov.ollama.ligado
      ? t('newAgent.provider.off')
      : p === 'claude-code' && prov && !prov.claudeCode.instalado
        ? t('newAgent.provider.notInstalled')
        : undefined
  const opcoesModelo = [
    { valor: '', rotulo: t('newAgent.best'), marca: <Icone nome="chip" tamanho={14} className="na-ia" /> },
    ...(painel?.provedores ?? []).flatMap((p) =>
      modelosDo(p.id).map((m) => {
        const sub = sobre(p.id)
        return {
          valor: `${p.id}|${m}`,
          rotulo: nomeDoModelo(p.id, m),
          grupo: p.nome,
          ...(sub ? { sub } : {}),
        }
      }),
    ),
  ]

  return (
    <div
      className="tm-pagina na"
      style={{ '--cor-agente': brotoColor[cor as keyof typeof brotoColor] } as never}
    >
      <header className="tm-topo">
        <button type="button" className="na-volta" onClick={() => vai(`/w/${ws}/equipe`)}>
          <Icone nome="esquerda" tamanho={14} />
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
              <button type="button" className="tm-link" onClick={() => vai(`/w/${ws}/ajustes/time`)}>
                {t('newAgent.bringTeam')}
              </button>
              <label className="tm-btn mini na-importar">
                <Icone nome="download" tamanho={14} />
                {t('newAgent.importJson')}
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) importa(f)
                    e.target.value = ''
                  }}
                />
              </label>
            </div>
            <div className="na-chips">
              {MODELOS.filter((m) => m.id !== 'zero').map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={modelo === m.id}
                  title={textoDe(m.instrucoes)}
                  onClick={() => escolhe(m.id)}
                >
                  <Broto cor={m.cor} tamanho={28} />
                  {textoDe(m.funcao)}
                </button>
              ))}
            </div>
          </section>
          <form className="na-form" onSubmit={cria}>
            <div className="na-esquerda">
              <div className="na-previa">
                <Broto
                  cor={cor}
                  chapeu={chapeu}
                  expressao={expressao}
                  agenteId="previa-novo"
                  tamanho={150}
                  seguir
                  interativo
                  estado={ocupado ? 'thinking' : 'idle'}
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
                      aria-pressed={cor === c}
                      style={{ background: brotoColor[c as keyof typeof brotoColor] }}
                      onClick={() => {
                        setCor(c)
                        reage('previa-novo', 'swirl')
                      }}
                    />
                  ))}
                </fieldset>
                <div>
                  <Segmentado
                    rotulo={t('newAgent.hat')}
                    valor={chapeu}
                    opcoes={BROTO_HATS.map((c) => ({ valor: c, texto: HAT_NAME[c] }))}
                    muda={(c) => {
                      setChapeu(c)
                      reage('previa-novo', 'pulinho')
                    }}
                  />
                </div>
              </div>
            </div>
            <div className="na-campos">
              <label className="na-campo">
                <span id="novo-nome-rotulo">{t('newAgent.name')}</span>
                <input
                  ref={campoNome}
                  value={nome}
                  aria-labelledby="novo-nome-rotulo"
                  aria-required="true"
                  aria-invalid={faltaNome || undefined}
                  aria-describedby={faltaNome ? 'novo-nome-erro' : undefined}
                  onChange={(e) => {
                    const v = e.target.value
                    setNome(v)
                    if (v.trim()) setFaltaNome(false)
                    if (modelo !== 'zero') return
                    const p = PISTAS.find(([re]) => re.test(v))
                    if (p && (!funcao || funcao === pista)) {
                      setFuncao(t(p[1]))
                      setInstrucoes(t(p[2]))
                      setPista(t(p[1]))
                    }
                  }}
                  maxLength={40}
                  placeholder={sugestoes[0] ?? t('newAgent.name.placeholder')}
                  autoFocus
                />
                {faltaNome && (
                  <span id="novo-nome-erro" className="erro-texto pequeno" role="alert">
                    {t('newAgent.name.missing')}
                  </span>
                )}
                {(!nome.trim() || nome === nomeSorteado) && sugestoes.length > 0 && (
                  <span className="sugestoes-nome">
                    {sugestoes
                      .filter((n) => n !== nome)
                      .map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => {
                            setNome(n)
                            setNomeSorteado(n)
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
                  value={funcao}
                  onChange={(e) => setFuncao(e.target.value)}
                  maxLength={80}
                  placeholder={t('newAgent.role.placeholder')}
                />
              </label>
              <label className="na-campo">
                <span>{t('newAgent.helps')}</span>
                <textarea
                  value={instrucoes}
                  onChange={(e) => setInstrucoes(e.target.value)}
                  rows={3}
                  placeholder={t('newAgent.helps.placeholder')}
                />
              </label>
              {pista && funcao === pista && (
                <p className="na-nota">{t('newAgent.hint', { pista: pista.toLowerCase() })}</p>
              )}
              <div className="na-campo">
                <span>{t('newAgent.model')}</span>
                <Escolha
                  rotulo={t('newAgent.model')}
                  cheia
                  valor={escolhida ? `${escolhida.provedor}|${escolhida.modelo}` : ''}
                  opcoes={opcoesModelo}
                  muda={(v) => {
                    const [p, m] = v.split('|')
                    setEscolhida(p && m ? { provedor: p as Provider, modelo: m } : null)
                  }}
                />
              </div>
              {(painel?.setores.length ?? 0) > 0 && (
                <div className="na-campo">
                  <span>{t('newAgent.sector')}</span>
                  <Escolha
                    rotulo={t('newAgent.sector')}
                    cheia
                    valor={setorId}
                    muda={setSetorId}
                    opcoes={opcoesSetores(painel?.setores ?? [], [
                      { valor: '', rotulo: t('newAgent.noSector') },
                    ])}
                  />
                </div>
              )}
              <p className="na-nota">{t('newAgent.arrivesMode', { modo: modoNome })}</p>
              <button
                type="button"
                className="tm-link sublinhado na-ver"
                aria-expanded={detalhes}
                onClick={() => setDetalhes((v) => !v)}
              >
                {t('newAgent.seeCan')}
              </button>
              {detalhes && (
                <div className="na-como">
                  {importado && <p>{t('newAgent.accessFromFile')}</p>}
                  <div>
                    <h4>{t('newAgent.canNow')}</h4>
                    <ul>
                      {como.jaPode.map((t) => (
                        <li key={t}>{t}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h4>{t('newAgent.notYet')}</h4>
                    <ul>
                      {como.aindaNao.map((t) => (
                        <li key={t}>{t}</li>
                      ))}
                    </ul>
                  </div>
                  <p>{t('newAgent.neverMore')}</p>
                </div>
              )}
              {importado && <p className="na-nota">{t('newAgent.imported')}</p>}
              {erro && (
                <p className="erro-texto" role="alert">
                  {erro}
                </p>
              )}
              <div className="na-acoes">
                <button type="button" className="tm-btn quieto" onClick={() => vai(`/w/${ws}/equipe`)}>
                  {t('newAgent.cancel')}
                </button>
                <button type="submit" className="tm-btn claro" disabled={ocupado}>
                  {ocupado ? t('newAgent.creating') : t('newAgent.create')}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}
