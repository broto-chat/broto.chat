import {
  type Agente,
  CHAPEUS_BROTO,
  type ChapeuBroto,
  CORES_BROTO,
  NOME_CHAPEU,
  nomeModo,
  type Provedor,
  politicaWorkspaceDe,
  sorteiaBroto,
  sugereNomes,
} from '@broto/tipos'
import { corBroto } from '@broto/tokens'
import { type FormEvent, useRef, useState } from 'react'
import { api, type Provedores } from '../../cliente/api'
import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { type Chave, useT } from '../../comum/i18n'
import { nomeDoModelo } from '../../comum/Modelo'
import { useCarrega } from '../../ganchos/carga'
import { Broto, reage } from '../../primitivas/Broto'
import { Escolha } from '../../primitivas/Escolha'
import { opcoesSetores } from '../../primitivas/Gente'
import { Icone } from '../../primitivas/Icone'
import { NOME_COR_BROTO } from '../../primitivas/nomeDaCor'
import { comoComeca } from './comoComeca'
import { MODELOS } from './modelos'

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
  const [sugestoes] = useState(() => sugereNomes([...usados], 4, Math.random))
  const doTime = () =>
    (painel?.agentes ?? []).map((a) => ({
      nome: a.nome,
      cor: a.cor,
      chapeu: a.chapeu,
      expressao: a.expressao,
    }))
  const [sorteio] = useState(() => sorteiaBroto(doTime()))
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
  const [chapeu, setChapeu] = useState<ChapeuBroto>(sorteio.chapeu)
  const [expressao, setExpressao] = useState<string>(sorteio.expressao)
  const sorteia = () => {
    const s = sorteiaBroto([...doTime(), { nome: nome || nomeSorteado, cor, chapeu, expressao }])
    if (!nome.trim() || nome === nomeSorteado) {
      setNome(s.nome)
      setNomeSorteado(s.nome)
    }
    setCor(s.cor)
    setChapeu(s.chapeu)
    setExpressao(s.expressao)
    reage('previa-novo', 'swirl')
  }
  const [aparencia, setAparencia] = useState(false)
  const [importado, setImportado] = useState<Partial<Agente> | null>(null)
  const [setorId, setSetorId] = useState('')
  const [instrucoes, setInstrucoes] = useState(textoDe(inicial?.instrucoes ?? null))
  const [provedor, setProvedor] = useState<Provedor>('demo')
  const [modeloIa, setModeloIa] = useState('demo')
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
      if (padrao) {
        setProvedor(padrao.provedor)
        setModeloIa(padrao.modelo)
      } else if (temAnthropic) {
        setProvedor('anthropic')
        setModeloIa('claude-sonnet-5-5')
      } else if (p.ollama.ligado && p.ollama.modelos[0]) {
        setProvedor('ollama')
        setModeloIa(p.ollama.modelos[0])
      }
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

  const modelosDo = (p: Provedor) =>
    p === 'ollama'
      ? prov?.ollama.modelos.length
        ? prov.ollama.modelos
        : ['llama3.2']
      : (painel?.provedores.find((x) => x.id === p)?.modelos ?? [])

  const como = comoComeca(
    painel?.grupos ?? [],
    importado?.acessos ?? MODELOS.find((x) => x.id === modelo)?.acessos,
  )
  const modoNome = nomeModo(politicaWorkspaceDe(painel?.workspace.ajustes.autonomia).modo).toLowerCase()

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
      const d = JSON.parse(await f.text()) as Partial<Agente> & { formato?: string }
      if (d.formato !== 'broto.chat/agente/1' || typeof d.nome !== 'string') throw new Error(NAO_E_AGENTE)
      setModelo('zero')
      setNome(usados.has(d.nome.toLowerCase()) ? `${d.nome} 2` : d.nome)
      setFuncao(d.funcao ?? '')
      setInstrucoes(d.instrucoes ?? '')
      if (d.cor && (CORES_BROTO as readonly string[]).includes(d.cor)) setCor(d.cor)
      if (d.expressao) setExpressao(d.expressao)
      if (d.provedor && d.modelo) {
        setProvedor(d.provedor)
        setModeloIa(d.modelo)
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

  return (
    <div className="novo-pagina">
      <section className="novo-sugestoes" aria-label={t('newAgent.suggestions')}>
        <p className="novo-sugestoes-titulo">
          {t('newAgent.start.ready')} <span className="discreto">{t('newAgent.start.orScratch')}</span>
          <label className="link-botao pequeno importar-agente">
            <Icone nome="download" tamanho={13} /> {t('newAgent.import')}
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
          <button type="button" className="link-botao pequeno" onClick={() => vai(`/w/${ws}/ajustes/time`)}>
            {t('newAgent.bringTeam')}
          </button>
        </p>
        <div className="sugestoes-trilha">
          {MODELOS.filter((m) => m.id !== 'zero').map((m) => (
            <button
              key={m.id}
              type="button"
              className={`cartao-sugestao ${modelo === m.id ? 'sel' : ''}`}
              onClick={() => escolhe(m.id)}
            >
              <Broto cor={m.cor} tamanho={48} />
              <span className="cartao-sugestao-textos">
                <strong>{textoDe(m.funcao)}</strong>
                <span>{textoDe(m.instrucoes).split('.')[0]}.</span>
              </span>
            </button>
          ))}
        </div>
      </section>
      <form className="novo-centro" onSubmit={cria}>
        <div className="novo-previa">
          <Broto
            cor={cor}
            chapeu={chapeu}
            expressao={expressao}
            agenteId="previa-novo"
            tamanho={96}
            seguir
            interativo
            estado={ocupado ? 'pensando' : 'parado'}
          />
          <button type="button" className="botao botao-fantasma botao-p novo-sortear" onClick={sorteia}>
            <Icone nome="reiniciar" tamanho={14} /> {t('newAgent.reroll')}
          </button>
        </div>
        <div className="novo-campos">
          <div className="grade-novo">
            <label className="campo-novo">
              <span id="novo-nome-rotulo">
                {t('newAgent.name')} <em className="obrigatorio">*</em>
              </span>
              <input
                ref={campoNome}
                value={nome}
                aria-labelledby="novo-nome-rotulo"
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
                  {nome.trim() ? t('newAgent.name.or') : t('newAgent.name.suggest')}{' '}
                  {sugestoes
                    .filter((n) => n !== nome)
                    .map((n) => (
                      <button
                        key={n}
                        type="button"
                        className="link-sutil"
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
            <label className="campo-novo">
              <span>{t('newAgent.role')}</span>
              <input
                value={funcao}
                onChange={(e) => setFuncao(e.target.value)}
                maxLength={80}
                placeholder={t('newAgent.role.placeholder')}
              />
            </label>
          </div>
          <label className="campo-novo">
            <span>{t('newAgent.helps')}</span>
            <textarea
              value={instrucoes}
              onChange={(e) => setInstrucoes(e.target.value)}
              rows={3}
              placeholder={t('newAgent.helps.placeholder')}
            />
          </label>
          {pista && funcao === pista && (
            <p className="dica-pista">
              <Icone nome="ia" tamanho={13} /> {t('newAgent.hint', { pista: pista.toLowerCase() })}
            </p>
          )}
          {(painel?.setores.length ?? 0) > 0 && (
            <div className="linha-modelo">
              <span>{t('newAgent.sector')}</span>
              <span className="espaco" />
              <Escolha
                rotulo={t('newAgent.sector')}
                variante="fantasma"
                valor={setorId}
                muda={setSetorId}
                opcoes={opcoesSetores(painel?.setores ?? [], [{ valor: '', rotulo: t('newAgent.noSector') }])}
              />
            </div>
          )}
          <div className="linha-modelo">
            <span>{t('newAgent.model')}</span>
            <span className="espaco" />
            <Escolha<Provedor>
              rotulo={t('newAgent.provider')}
              variante="fantasma"
              valor={provedor}
              opcoes={(painel?.provedores ?? []).map((p) => ({
                valor: p.id,
                rotulo: p.nome,
                ...(p.id === 'ollama' && prov && !prov.ollama.ligado
                  ? { sub: t('newAgent.provider.off') }
                  : p.id === 'claude-code' && prov && !prov.claudeCode.instalado
                    ? { sub: t('newAgent.provider.notInstalled') }
                    : p.local
                      ? { sub: t('newAgent.provider.local') }
                      : {}),
              }))}
              muda={(p) => {
                setProvedor(p)
                setModeloIa(modelosDo(p)[0] ?? '')
              }}
            />
            {modelosDo(provedor).length > 1 && (
              <Escolha
                rotulo={t('newAgent.model')}
                variante="fantasma"
                valor={modeloIa}
                opcoes={modelosDo(provedor).map((m) => ({
                  valor: m,
                  rotulo: nomeDoModelo(provedor, m),
                  sub: m,
                }))}
                muda={setModeloIa}
              />
            )}
          </div>
          <div className="novo-aparencia">
            <button
              type="button"
              className="linha-modelo novo-aparencia-abre"
              aria-expanded={aparencia}
              onClick={() => setAparencia((v) => !v)}
            >
              <span>{t('newAgent.appearance')}</span>
              <span className="espaco" />
              <Broto cor={cor} chapeu={chapeu} expressao={expressao} tamanho={22} />
              <Icone nome={aparencia ? 'cima' : 'baixo'} tamanho={14} />
            </button>
            {aparencia && (
              <div className="novo-aparencia-corpo">
                <fieldset className="chapeus-novo" aria-label={t('newAgent.hat')}>
                  {CHAPEUS_BROTO.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={chapeu === c}
                      className={chapeu === c ? 'sel' : ''}
                      onClick={() => {
                        setChapeu(c)
                        reage('previa-novo', 'pulinho')
                      }}
                    >
                      <Broto cor={cor} chapeu={c} expressao={expressao} tamanho={34} />
                      <span>{NOME_CHAPEU[c]}</span>
                    </button>
                  ))}
                </fieldset>
                <fieldset className="cores-pontos" aria-label={t('newAgent.color')}>
                  {CORES_BROTO.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={t(NOME_COR_BROTO[c])}
                      aria-pressed={cor === c}
                      className={cor === c ? 'sel' : ''}
                      onClick={() => {
                        setCor(c)
                        reage('previa-novo', 'swirl')
                      }}
                    >
                      <span
                        className="ponto-cor"
                        style={{ background: corBroto[c as keyof typeof corBroto] }}
                      />
                    </button>
                  ))}
                </fieldset>
              </div>
            )}
          </div>
          <section className="novo-como-comeca" aria-labelledby="novo-como-titulo">
            <h3 id="novo-como-titulo">
              {t('newAgent.arrives', { nome: nome.trim() || t('newAgent.theAgent') })}
            </h3>
            {importado && <p className="discreto pequeno">{t('newAgent.accessFromFile')}</p>}
            <div className="novo-como-listas">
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
                <p className="discreto pequeno">{t('newAgent.oneByOne')}</p>
              </div>
            </div>
            <p className="pequeno">{t('newAgent.asksOk', { modo: modoNome })}</p>
            <p className="discreto pequeno">{t('newAgent.neverMore')}</p>
          </section>
          {importado && (
            <p className="dica-pista">
              <Icone nome="download" tamanho={13} /> {t('newAgent.imported')}
            </p>
          )}
          {erro && (
            <p className="erro-texto" role="alert">
              {erro}
            </p>
          )}
          <button type="submit" className="botao botao-claro novo-criar" disabled={ocupado}>
            {ocupado ? t('newAgent.creating') : t('newAgent.create')}
          </button>
        </div>
      </form>
    </div>
  )
}
