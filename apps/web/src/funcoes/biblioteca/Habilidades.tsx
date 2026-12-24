import { forSkillMd, READY_SKILLS, type Skill } from '@broto/types'
import { type ChangeEvent, type FormEvent, useRef, useState } from 'react'
import { api } from '../../cliente/api'
import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { Broto } from '../../primitivas/Broto'
import { baixa } from '../../primitivas/baixar'
import { Botao, Campo } from '../../primitivas/base'
import { Escolha } from '../../primitivas/Escolha'
import { Icone } from '../../primitivas/Icone'
import { Menu } from '../../primitivas/Menu'
import { Modal } from '../../primitivas/Modal'
import { opcaoAgente } from '../../primitivas/opcoes'
import { AcoesDaPagina } from '../../primitivas/Pagina'

export function Habilidades() {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const [editando, setEditando] = useState<Skill | 'nova' | null>(null)
  const [aviso, setAviso] = useState('')
  const [erro, setErro] = useState('')
  const [apagar, setApagar] = useState<Skill | null>(null)
  const [doGithub, setDoGithub] = useState(false)
  const arquivo = useRef<HTMLInputElement>(null)
  if (!painel) return null
  const habilidades = painel.habilidades
  const principal =
    painel.agentes.find((a) => a.id === painel.workspace.ajustes.principalId) ?? painel.agentes[0]
  const nomes = new Set(habilidades.map((h) => h.nome))
  const prontas = READY_SKILLS.filter((h) => !nomes.has(h.nome))

  const usa = async (h: Skill) => {
    const a = painel.agentes.find((x) => x.id === h.agenteId) ?? principal
    if (!a) return
    const c =
      painel.conversas.find((x) => x.tipo === 'direct' && x.agenteId === a.id) ??
      (await api.conversaCom(ws, a.id))
    await api.envia(ws, c.id, `/${h.nome}`)
    vai(`/w/${ws}/c/${c.id}`)
  }
  const importa = async (ev: ChangeEvent<HTMLInputElement>) => {
    const f = ev.currentTarget.files?.[0]
    ev.currentTarget.value = ''
    if (!f) return
    try {
      const h = await api.importaSkill(ws, await f.text())
      setAviso(t('library.skills.imported', { name: h.nome }))
    } catch (x) {
      setErro((x as Error).message)
    }
  }

  return (
    <>
      <AcoesDaPagina>
        <Menu
          rotulo={t('library.skills.addMenu')}
          classeBase="secoes-botao"
          gatilho={
            <>
              {t('library.skills.add')}
              <Icone nome="baixo" tamanho={13} />
            </>
          }
          itens={[
            { rotulo: t('library.skills.fromGithub'), icone: 'link', faz: () => setDoGithub(true) },
            {
              rotulo: t('library.skills.import'),
              icone: 'download',
              faz: () => arquivo.current?.click(),
            },
          ]}
        />
        <button type="button" className="secoes-botao principal" onClick={() => setEditando('nova')}>
          {t('library.skills.new')}
        </button>
      </AcoesDaPagina>
      <input
        ref={arquivo}
        type="file"
        accept=".md,text/markdown"
        hidden
        aria-label={t('library.skills.import')}
        onChange={importa}
      />
      <div className="habilidades">
        {doGithub && (
          <HabilidadesDoGithub
            fecha={(msg) => {
              setDoGithub(false)
              setAviso(msg)
            }}
          />
        )}
        {aviso && <p className="papel-texto-pronto">{aviso}</p>}
        {erro && <p className="erro-texto">{erro}</p>}
        {editando && (
          <section className="cartao">
            <EditorHabilidade
              habilidade={editando === 'nova' ? null : editando}
              fecha={(msg) => {
                setEditando(null)
                if (msg) setAviso(msg)
              }}
            />
          </section>
        )}
        <section className="habilidades-time">
          <header>
            <h2>{t('library.skills.team')}</h2>
            <span>{t('library.skills.callHint')}</span>
          </header>
          <ul>
            {habilidades.map((h) => {
              const dono = painel.agentes.find((a) => a.id === h.agenteId)
              const usos =
                h.usos === 1
                  ? t('library.skills.uses.one', { n: h.usos })
                  : t('library.skills.uses.other', { n: h.usos })
              return (
                <li key={h.id} className="habilidade">
                  <div className="habilidade-topo">
                    <span className="habilidade-caixa" aria-hidden="true">
                      <Icone nome="raio" tamanho={16} />
                    </span>
                    <div>
                      <h3>{h.titulo}</h3>
                      <code>/{h.nome}</code>
                    </div>
                    <Menu
                      rotulo={t('library.skills.more', { name: h.nome })}
                      classeBase="secoes-icone"
                      className="habilidade-mais"
                      itens={[
                        { rotulo: t('library.skills.edit'), icone: 'lapis', faz: () => setEditando(h) },
                        {
                          rotulo: t('library.skills.downloadTitle'),
                          icone: 'download',
                          faz: () => baixa(`${h.nome}.SKILL.md`, forSkillMd(h)),
                        },
                        {
                          rotulo: t('library.skills.delete', { name: h.nome }),
                          icone: 'lixo',
                          perigo: true,
                          faz: () => setApagar(h),
                        },
                      ]}
                    />
                  </div>
                  <p>{h.descricao}</p>
                  <div className="habilidade-rodape">
                    <span>
                      <span>{usos} ·</span>
                      {dono ? (
                        <>
                          <Broto cor={dono.cor} agenteId={dono.id} expressao={dono.expressao} tamanho={16} />
                          {t('library.skills.onlyAgent', { name: dono.nome })}
                        </>
                      ) : (
                        t('library.skills.anyAgent')
                      )}
                    </span>
                    <button type="button" className="habilidade-usar" onClick={() => usa(h)}>
                      {t('library.skills.use')}
                    </button>
                  </div>
                </li>
              )
            })}
            <li>
              <button type="button" className="habilidade-ensinar" onClick={() => setEditando('nova')}>
                <strong>
                  <Icone nome="mais" tamanho={15} />
                  {t('library.skills.teach')}
                </strong>
                <span>{t('library.skills.teachHint')}</span>
              </button>
            </li>
          </ul>
        </section>
        {prontas.length > 0 && (
          <section className="habilidades-prontas">
            <h2>{t('library.catalog.title')}</h2>
            <ul>
              {prontas.map((h) => (
                <li key={h.nome}>
                  <div>
                    <h3>{h.titulo}</h3>
                    <span>{h.descricao}</span>
                  </div>
                  <button
                    type="button"
                    className="secoes-botao mini"
                    aria-label={t('library.catalog.addOne', { title: h.titulo })}
                    onClick={async () => {
                      setErro('')
                      try {
                        await api.criaHabilidade(ws, { ...h, agenteId: null })
                      } catch (x) {
                        setErro((x as Error).message)
                      }
                    }}
                  >
                    {t('library.catalog.add')}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {apagar && (
        <Modal
          titulo={t('library.skills.deleteQuestion', { name: apagar.nome })}
          texto={t('library.skills.deleteText')}
          fecha={() => setApagar(null)}
          rodape={
            <>
              <Botao tipo="fantasma" onClick={() => setApagar(null)}>
                {t('library.skillEditor.cancel')}
              </Botao>
              <Botao
                tipo="perigo"
                onClick={() => {
                  api.apagaHabilidade(ws, apagar.id)
                  setApagar(null)
                }}
              >
                {t('library.skills.deleteTitle')}
              </Botao>
            </>
          }
        />
      )}
    </>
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
    if (!previa) return
    setErro('')
    setOcupado(true)
    try {
      const r = await api.importaSkillsGithub(ws, url, previa.sha, [...marcadas])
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

export function EditorHabilidade({
  habilidade,
  fecha,
}: {
  habilidade: Skill | null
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
