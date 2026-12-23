import { type Entrega, HABILIDADES_PRONTAS, type Habilidade, paraSkillMd } from '@broto/tipos'
import { type FormEvent, useMemo, useState } from 'react'
import { api } from '../../cliente/api'
import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { type Chave, useT } from '../../comum/i18n'
import { useCarrega } from '../../ganchos/carga'
import { Broto } from '../../primitivas/Broto'
import { baixa } from '../../primitivas/baixar'
import { Botao, Campo, quando, Vazio } from '../../primitivas/base'
import { Escolha } from '../../primitivas/Escolha'
import { Icone } from '../../primitivas/Icone'
import { opcaoAgente, opcoesAgentes } from '../../primitivas/opcoes'
import { PaginaComAbas } from '../../primitivas/Pagina'
import { Cerebro } from './Cerebro'

const ABAS: [string, Chave][] = [
  ['arquivos', 'library.tab.files'],
  ['habilidades', 'library.tab.skills'],
  ['wiki', 'library.tab.brain'],
]

const DICAS: Record<string, Chave> = {
  arquivos: 'library.files.hint',
  habilidades: 'library.skills.hint',
  wiki: 'library.brain.hint',
}

export function Biblioteca({ aba, id }: { aba: string; id?: string | undefined }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  return (
    <PaginaComAbas
      titulo={t('library.title')}
      texto={t(DICAS[aba] ?? 'library.files.hint')}
      atual={aba}
      ir={(k) => vai(`/w/${ws}/biblioteca/${k}`)}
      largura={aba === 'wiki' ? 'larga' : 'media'}
      abas={ABAS.map(([k, r]) => ({
        chave: k,
        rotulo: t(r),
        icone: k === 'arquivos' ? 'arquivo' : k === 'habilidades' ? 'raio' : 'wiki',
      }))}
    >
      {aba === 'habilidades' ? <Habilidades /> : aba === 'wiki' ? <Cerebro id={id} /> : <Arquivos />}
    </PaginaComAbas>
  )
}

function Arquivos() {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const [lista, setLista] = useState<Entrega[] | null>(null)
  const [busca, setBusca] = useState('')
  const [agente, setAgente] = useState('')
  const [tipo, setTipo] = useState('todos')
  useCarrega(
    () =>
      api
        .entregas(ws)
        .then(setLista)
        .catch(() => setLista([])),
    [ws],
    { aviso: (a) => a.tipo === 'entrega' },
  )
  const filtrada = useMemo(
    () =>
      (lista ?? []).filter(
        (e) =>
          (!agente || e.agenteId === agente) &&
          (tipo === 'todos' || tipoDoFormato(e.formato) === tipo) &&
          (!busca || `${e.titulo} ${e.caminho}`.toLowerCase().includes(busca.toLowerCase())),
      ),
    [lista, busca, agente, tipo],
  )
  if (lista === null) return null
  if (lista.length === 0)
    return (
      <Vazio titulo={t('library.files.empty.title')} texto={t('library.files.empty.text')} estado="parado" />
    )
  const fixa = async (e: Entrega) => {
    const nova = await api.fixaEntrega(ws, e.id, !e.fixada)
    setLista((l) =>
      (l ?? [])
        .map((x) => (x.id === nova.id ? nova : x))
        .sort((a, b) => Number(b.fixada) - Number(a.fixada) || b.criadoEm - a.criadoEm),
    )
  }
  const fixadas = filtrada.filter((e) => e.fixada)
  const outras = filtrada.filter((e) => !e.fixada)
  const linha = (e: Entrega) => {
    const a = agentes.find((x) => x.id === e.agenteId)
    return (
      <li key={e.id} className="linha-acoes-ao-passar">
        <a className="linha-abre" href={api.urlEntrega(ws, e.id)} target="_blank" rel="noreferrer">
          <span className={`arquivo-formato formato-${e.formato}`}>
            {e.formato.slice(0, 4).toUpperCase()}
          </span>
          <span className="item-textos">
            <span className="item-nome">{e.titulo}</span>
            <span className="item-sub">
              {a ? (
                <>
                  <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={18} /> {a.nome}
                </>
              ) : (
                '—'
              )}{' '}
              · {quando(e.criadoEm)} · {tamanhoLegivel(e.tamanho)}
            </span>
          </span>
        </a>
        <button
          type="button"
          className={`botao-icone acao-ao-passar ${e.fixada ? 'fixa' : ''}`}
          aria-label={
            e.fixada
              ? t('library.files.unpin', { title: e.titulo })
              : t('library.files.pinToTop', { title: e.titulo })
          }
          aria-pressed={e.fixada}
          title={e.fixada ? t('library.files.unpinTitle') : t('library.files.pinTitle')}
          onClick={() => fixa(e)}
        >
          <Icone nome="fixar" tamanho={15} />
        </button>
        <a
          className="botao-icone acao-ao-passar"
          href={api.urlEntrega(ws, e.id)}
          download
          aria-label={t('library.files.download', { title: e.titulo })}
          title={t('library.files.downloadTitle')}
        >
          <Icone nome="download" tamanho={15} />
        </a>
      </li>
    )
  }
  return (
    <section>
      <div className="linha margem-baixo filtros-linha">
        <input
          type="search"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder={t('library.files.search')}
          aria-label={t('library.files.search')}
        />
        <Escolha
          rotulo={t('library.files.filterAgent')}
          valor={agente}
          opcoes={opcoesAgentes(agentes, [{ valor: '', rotulo: t('library.files.allAgents') }])}
          muda={setAgente}
        />
      </div>
      <div className="filtros margem-baixo">
        {TIPOS_ARQUIVO.map(([k, rotulo]) => {
          const n = (lista ?? []).filter((e) => k === 'todos' || tipoDoFormato(e.formato) === k).length
          if (!n && k !== 'todos') return null
          return (
            <button
              key={k}
              type="button"
              className={`pilula ${tipo === k ? 'sel' : ''}`}
              aria-pressed={tipo === k}
              onClick={() => setTipo(k)}
            >
              {t(rotulo)} <span className="discreto">{n}</span>
            </button>
          )
        })}
      </div>
      {fixadas.length > 0 && (
        <>
          <p className="secao-titulo">{t('library.files.pinned')}</p>
          <ul className="lista-entregas grande">{fixadas.map(linha)}</ul>
        </>
      )}
      {outras.length > 0 && (
        <>
          {fixadas.length > 0 && <p className="secao-titulo">{t('library.files.all')}</p>}
          <ul className="lista-entregas grande">{outras.map(linha)}</ul>
        </>
      )}
      {filtrada.length === 0 && <p className="discreto">{t('library.files.noMatch')}</p>}
    </section>
  )
}

const TIPOS_ARQUIVO: [string, Chave][] = [
  ['todos', 'library.type.all'],
  ['documento', 'library.type.document'],
  ['planilha', 'library.type.spreadsheet'],
  ['codigo', 'library.type.code'],
  ['imagem', 'library.type.image'],
  ['outro', 'library.type.other'],
]
const tipoDoFormato = (f: string) =>
  ['md', 'txt', 'pdf', 'docx', 'doc', 'html'].includes(f)
    ? 'documento'
    : ['csv', 'xlsx', 'xls', 'tsv'].includes(f)
      ? 'planilha'
      : ['ts', 'tsx', 'js', 'py', 'json', 'sh', 'sql', 'css'].includes(f)
        ? 'codigo'
        : ['png', 'jpg', 'jpeg', 'svg', 'gif', 'webp'].includes(f)
          ? 'imagem'
          : 'outro'

const tamanhoLegivel = (b: number) =>
  b < 1024 ? `${b} B` : b < 1024 * 1024 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`

function Habilidades() {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const [editando, setEditando] = useState<Habilidade | 'nova' | null>(null)
  const [aviso, setAviso] = useState('')
  const [apagar, setApagar] = useState<string | null>(null)
  const [catalogo, setCatalogo] = useState(false)
  const [doGithub, setDoGithub] = useState(false)
  if (!painel) return null
  const habilidades = painel.habilidades
  const principal =
    painel.agentes.find((a) => a.id === painel.workspace.ajustes.principalId) ?? painel.agentes[0]

  const usa = async (h: Habilidade) => {
    const a = painel.agentes.find((x) => x.id === h.agenteId) ?? principal
    if (!a) return
    const c =
      painel.conversas.find((x) => x.tipo === 'direta' && x.agenteId === a.id) ??
      (await api.conversaCom(ws, a.id))
    await api.envia(ws, c.id, `/${h.nome}`)
    vai(`/w/${ws}/c/${c.id}`)
  }

  return (
    <section>
      <div className="linha margem-baixo">
        <span className="espaco" />
        <Botao
          tipo="fantasma"
          pequeno
          icone={catalogo ? 'x' : 'pilha'}
          aria-expanded={catalogo}
          onClick={() => setCatalogo((v) => !v)}
        >
          {catalogo ? t('library.skills.closeCatalog') : t('library.skills.fromCatalog')}
        </Botao>
        <Botao
          tipo="fantasma"
          pequeno
          icone={doGithub ? 'x' : 'link'}
          aria-expanded={doGithub}
          onClick={() => setDoGithub((v) => !v)}
        >
          {doGithub ? t('library.skills.close') : t('library.skills.fromGithub')}
        </Botao>
        <label
          className="botao botao-fantasma botao-p importar-agente importar-skill"
          title={t('library.skills.importTitle')}
        >
          <Icone nome="download" tamanho={14} /> {t('library.skills.import')}
          <input
            type="file"
            accept=".md,text/markdown"
            onChange={async (ev) => {
              const f = ev.currentTarget.files?.[0]
              ev.currentTarget.value = ''
              if (!f) return
              try {
                const h = await api.importaSkill(ws, await f.text())
                setAviso(t('library.skills.imported', { name: h.nome }))
              } catch (x) {
                setAviso((x as Error).message)
              }
            }}
          />
        </label>
        <Botao tipo="principal" pequeno icone="mais" onClick={() => setEditando('nova')}>
          {t('library.skills.new')}
        </Botao>
      </div>
      {catalogo && <CatalogoHabilidades />}
      {doGithub && (
        <HabilidadesDoGithub
          fecha={(msg) => {
            setDoGithub(false)
            setAviso(msg)
          }}
        />
      )}
      {aviso && <p className="papel-texto-pronto margem-baixo">{aviso}</p>}
      {editando && (
        <section className="cartao margem-baixo">
          <EditorHabilidade
            habilidade={editando === 'nova' ? null : editando}
            fecha={(msg) => {
              setEditando(null)
              if (msg) setAviso(msg)
            }}
          />
        </section>
      )}
      {habilidades.length === 0 && !editando ? (
        <Vazio
          titulo={t('library.skills.empty.title')}
          texto={t('library.skills.empty.text')}
          estado="parado"
        >
          <Botao tipo="principal" icone="mais" onClick={() => setEditando('nova')}>
            {t('library.skills.new')}
          </Botao>
        </Vazio>
      ) : (
        <ul className="grade-habilidades">
          {habilidades.map((h) => {
            const dono = painel.agentes.find((a) => a.id === h.agenteId)
            return (
              <li key={h.id} className="cartao-habilidade">
                <div className="linha">
                  <span className="habilidade-icone">
                    <Icone nome="raio" tamanho={16} />
                  </span>
                  <span className="item-textos">
                    <strong>{h.titulo}</strong>
                    <span className="discreto pequeno">
                      <code className="habilidade-nome">/{h.nome}</code> ·{' '}
                      {h.usos === 1
                        ? t('library.skills.uses.one', { n: h.usos })
                        : t('library.skills.uses.other', { n: h.usos })}
                    </span>
                  </span>
                </div>
                {h.descricao && <span className="discreto">{h.descricao}</span>}
                <span className="discreto pequeno">
                  {dono ? (
                    <>
                      <Broto cor={dono.cor} agenteId={dono.id} expressao={dono.expressao} tamanho={14} />{' '}
                      {t('library.skills.onlyAgent', { name: dono.nome })}
                    </>
                  ) : (
                    t('library.skills.anyAgent')
                  )}
                </span>
                <div className="linha habilidade-acoes acao-ao-passar">
                  <Botao pequeno tipo="secundario" icone="play" onClick={() => usa(h)}>
                    {t('library.skills.use')}
                  </Botao>
                  <Botao pequeno tipo="fantasma" onClick={() => setEditando(h)}>
                    {t('library.skills.edit')}
                  </Botao>
                  <Botao
                    pequeno
                    tipo="fantasma"
                    title={t('library.skills.downloadTitle')}
                    onClick={() => baixa(`${h.nome}.SKILL.md`, paraSkillMd(h))}
                  >
                    {'SKILL.md'}
                  </Botao>
                  <span className="espaco" />
                  <button
                    type="button"
                    className={`botao-icone ${apagar === h.id ? 'perigo' : ''}`}
                    aria-label={
                      apagar === h.id
                        ? t('library.skills.confirmDelete', { name: h.nome })
                        : t('library.skills.delete', { name: h.nome })
                    }
                    title={apagar === h.id ? t('library.skills.clickAgain') : t('library.skills.deleteTitle')}
                    onClick={() => {
                      if (apagar !== h.id) {
                        setApagar(h.id)
                        setTimeout(() => setApagar((x) => (x === h.id ? null : x)), 3000)
                        return
                      }
                      api.apagaHabilidade(ws, h.id)
                    }}
                  >
                    <Icone nome="lixo" tamanho={15} />
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

type PreviaGithub = Awaited<ReturnType<typeof api.previaSkillsGithub>>

function HabilidadesDoGithub({ fecha }: { fecha: (mensagem: string) => void }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const [url, setUrl] = useState('')
  const [previa, setPrevia] = useState<PreviaGithub | null>(null)
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set())
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const procura = async (ev: FormEvent) => {
    ev.preventDefault()
    setErro('')
    setPrevia(null)
    setOcupado(true)
    try {
      const p = await api.previaSkillsGithub(ws, url)
      setPrevia(p)
      setMarcadas(new Set(p.skills.filter((s) => !s.existe).map((s) => s.caminho)))
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setOcupado(false)
    }
  }
  const importa = async () => {
    setErro('')
    setOcupado(true)
    try {
      const r = await api.importaSkillsGithub(ws, url, [...marcadas])
      const n = r.criadas.length
      fecha(
        n === 0
          ? t('library.github.noneNew')
          : n === 1
            ? t('library.skills.imported', { name: r.criadas[0]?.nome ?? '' })
            : t('library.github.importedMany', { n }),
      )
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setOcupado(false)
    }
  }
  const alterna = (caminho: string) =>
    setMarcadas((m) => {
      const n = new Set(m)
      if (n.has(caminho)) n.delete(caminho)
      else n.add(caminho)
      return n
    })
  return (
    <section className="cartao margem-baixo catalogo-habilidades">
      <h2>{t('library.skills.fromGithub')}</h2>
      <form className="linha" onSubmit={procura}>
        <input
          className="espaco"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder={t('library.github.placeholder')}
          aria-label={t('library.github.link')}
          required
        />
        <Botao tipo="secundario" pequeno icone="busca" type="submit" disabled={ocupado || !url.trim()}>
          {t('library.github.search')}
        </Botao>
      </form>
      <p className="discreto">{t('library.github.hint')}</p>
      {erro && <p className="erro-texto">{erro}</p>}
      {previa && (
        <>
          {previa.comAppDoGithub && <p className="discreto">{t('library.github.readWithApp')}</p>}
          {previa.skills.length === 0 ? (
            <p className="discreto">{t('library.github.none', { source: previa.fonte })}</p>
          ) : (
            <ul className="loja-lista">
              {previa.skills.map((s) => {
                const marcado = marcadas.has(s.caminho)
                return (
                  <li key={s.caminho} className="loja-linha">
                    <span className="habilidade-icone">
                      <Icone nome="raio" tamanho={16} />
                    </span>
                    <span className="loja-linha-textos">
                      <span>
                        <strong>{s.titulo}</strong> <code className="discreto">/{s.nome}</code>
                        {s.anexos > 0 && (
                          <span className="discreto">
                            {' '}
                            {t('library.github.attachments', { n: s.anexos })}
                          </span>
                        )}
                      </span>
                      <span className="discreto">
                        {s.existe ? t('library.github.exists') : s.descricao || s.caminho}
                      </span>
                    </span>
                    <button
                      type="button"
                      className="botao botao-secundario botao-p"
                      aria-pressed={marcado}
                      disabled={s.existe}
                      onClick={() => alterna(s.caminho)}
                    >
                      <Icone nome={marcado ? 'ok' : 'mais'} tamanho={14} />{' '}
                      {marcado ? t('library.github.chosen') : t('library.github.choose')}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          {previa.falhas.length > 0 && (
            <p className="discreto">
              {t('library.github.failures', {
                list: previa.falhas.map((f) => `${f.caminho} (${f.motivo})`).join('; '),
              })}
            </p>
          )}
          {previa.cortadas > 0 && (
            <p className="discreto">{t('library.github.cut', { n: previa.cortadas })}</p>
          )}
          {previa.skills.length > 0 && (
            <div className="linha">
              <span className="espaco" />
              <Botao
                tipo="principal"
                pequeno
                icone="download"
                disabled={ocupado || marcadas.size === 0}
                onClick={importa}
              >
                {marcadas.size === 1
                  ? t('library.github.import.one')
                  : t('library.github.import.other', { n: marcadas.size })}
              </Botao>
            </div>
          )}
        </>
      )}
    </section>
  )
}

function CatalogoHabilidades() {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const habilidades = useEstado((e) => e.painel?.habilidades)
  const nomes = new Set((habilidades ?? []).map((h) => h.nome))
  const [erro, setErro] = useState('')
  const faltam = HABILIDADES_PRONTAS.filter((h) => !nomes.has(h.nome))
  return (
    <section className="cartao margem-baixo catalogo-habilidades">
      <h2>{t('library.catalog.title')}</h2>
      {erro && <p className="erro-texto">{erro}</p>}
      {faltam.length === 0 ? (
        <p className="discreto">{t('library.catalog.all')}</p>
      ) : (
        <ul className="loja-lista">
          {faltam.map((h) => (
            <li key={h.nome} className="loja-linha">
              <span className="habilidade-icone">
                <Icone nome="raio" tamanho={16} />
              </span>
              <span className="loja-linha-textos">
                <span>
                  <strong>{h.titulo}</strong> <code className="discreto">/{h.nome}</code>
                </span>
                <span className="discreto">{h.descricao}</span>
              </span>
              <button
                type="button"
                className="botao botao-secundario botao-p"
                onClick={async () => {
                  setErro('')
                  try {
                    await api.criaHabilidade(ws, { ...h, agenteId: null })
                  } catch (x) {
                    setErro((x as Error).message)
                  }
                }}
              >
                <Icone nome="mais" tamanho={14} /> {t('library.catalog.add')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export function EditorHabilidade({
  habilidade,
  fecha,
}: {
  habilidade: Habilidade | null
  fecha: (mensagem?: string) => void
}) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const [nome, setNome] = useState(habilidade?.nome ?? '')
  const [titulo, setTitulo] = useState(habilidade?.titulo ?? '')
  const [descricao, setDescricao] = useState(habilidade?.descricao ?? '')
  const [instrucao, setInstrucao] = useState(habilidade?.instrucao ?? '')
  const [agenteId, setAgenteId] = useState(habilidade?.agenteId ?? '')
  const [erro, setErro] = useState('')
  const salva = async (e: FormEvent) => {
    e.preventDefault()
    setErro('')
    const d = { nome, titulo, descricao, instrucao, agenteId: agenteId || null }
    try {
      const h = habilidade ? await api.mudaHabilidade(ws, habilidade.id, d) : await api.criaHabilidade(ws, d)
      fecha(t('library.skillEditor.saved', { name: h.nome }))
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  return (
    <form className="nova-rotina" onSubmit={salva}>
      <div className="grade-2">
        <Campo rotulo={t('library.skillEditor.title')}>
          <input
            value={titulo}
            onChange={(e) => {
              setTitulo(e.target.value)
              if (!habilidade && (!nome || nome === nomeDe(titulo))) setNome(nomeDe(e.target.value))
            }}
            required
            placeholder={t('library.skillEditor.titlePlaceholder')}
          />
        </Campo>
        <Campo rotulo={t('library.skillEditor.shortcut')} dica={t('library.skillEditor.shortcutHint')}>
          <span className="campo-barra">
            <span aria-hidden="true">/</span>
            <input value={nome} onChange={(e) => setNome(e.target.value)} required className="mono" />
          </span>
        </Campo>
      </div>
      <Campo rotulo={t('library.skillEditor.purpose')}>
        <input
          value={descricao}
          onChange={(e) => setDescricao(e.target.value)}
          placeholder={t('library.skillEditor.purposePlaceholder')}
        />
      </Campo>
      <Campo rotulo={t('library.skillEditor.steps')} dica={t('library.skillEditor.stepsHint')}>
        <textarea
          value={instrucao}
          onChange={(e) => setInstrucao(e.target.value)}
          required
          rows={6}
          placeholder={t('library.skillEditor.stepsPlaceholder')}
        />
      </Campo>
      <Campo rotulo={t('library.skillEditor.whoCanUse')}>
        <Escolha
          rotulo={t('library.skillEditor.whoCanUse')}
          cheia
          valor={agenteId}
          opcoes={[
            { valor: '', rotulo: t('library.skillEditor.anyAgent') },
            ...agentes.map((a) => ({
              ...opcaoAgente(a),
              rotulo: t('library.skillEditor.onlyAgent', { name: a.nome }),
            })),
          ]}
          muda={setAgenteId}
        />
      </Campo>
      {erro && <p className="erro-texto">{erro}</p>}
      <div className="linha">
        <span className="espaco" />
        <Botao tipo="fantasma" onClick={() => fecha()}>
          {t('library.skillEditor.cancel')}
        </Botao>
        <Botao tipo="principal" type="submit" icone="ok">
          {t('library.skillEditor.save')}
        </Botao>
      </div>
    </form>
  )
}

const nomeDe = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)
