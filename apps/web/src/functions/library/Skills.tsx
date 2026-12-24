import { forSkillMd, READY_SKILLS, type Skill } from '@broto/types'
import { type ChangeEvent, type FormEvent, useRef, useState } from 'react'
import { api } from '../../client/api'
import { go } from '../../client/route'
import { useEstado } from '../../client/store'
import { useT } from '../../common/i18n'
import { useFocus } from '../../hooks/dom'
import { useEvent } from '../../hooks/event'
import { Broto } from '../../primitives/Broto'
import { Button, Field } from '../../primitives/base'
import { Choice } from '../../primitives/Choice'
import { download } from '../../primitives/download'
import { Icon } from '../../primitives/Icon'
import { Menu } from '../../primitives/Menu'
import { Modal } from '../../primitives/Modal'
import { agentOption } from '../../primitives/options'
import { PageActions } from '../../primitives/Page'
import { GithubItem } from './GithubItem'
import { SkillOriginLink } from './SkillReading'
import { ToReview } from './ToReview'

export function Skills() {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const panel = useEstado((e) => e.painel)
  const [editing, setEditing] = useState<Skill | 'nova' | null>(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [remove, setDelete] = useState<Skill | null>(null)
  const [ofGithub, setOfGithub] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const noticeLine = useRef<HTMLParagraphElement>(null)
  const newButton = useRef<HTMLButtonElement>(null)
  const [announced, setAnnounced] = useState(0)
  useFocus(() => (announced ? noticeLine.current : null), [announced])
  const announce = (message: string) => {
    setNotice(message)
    setAnnounced((n) => n + 1)
  }
  if (!panel) return null
  const skills = panel.habilidades
  const main = panel.agentes.find((a) => a.id === panel.workspace.ajustes.principalId) ?? panel.agentes[0]
  const names = new Set(skills.map((h) => h.nome))
  const ready = READY_SKILLS.filter((h) => !names.has(h.nome))

  const use = async (h: Skill) => {
    const a = panel.agentes.find((x) => x.id === h.agenteId) ?? main
    if (!a) return
    const c =
      panel.conversas.find((x) => x.tipo === 'direct' && x.agenteId === a.id) ??
      (await api.conversaCom(ws, a.id))
    await api.envia(ws, c.id, `/${h.nome}`)
    go(`/w/${ws}/c/${c.id}`)
  }
  const importing = async (ev: ChangeEvent<HTMLInputElement>) => {
    const f = ev.currentTarget.files?.[0]
    ev.currentTarget.value = ''
    if (!f) return
    try {
      const h = await api.importaSkill(ws, await f.text())
      setNotice(
        h.estado === 'proposed'
          ? t('library.skills.waiting.one', { n: 1 })
          : t('library.skills.imported', { name: h.nome }),
      )
    } catch (x) {
      setError((x as Error).message)
    }
  }

  return (
    <>
      <PageActions>
        <Menu
          rotulo={t('library.skills.addMenu')}
          classeBase="secoes-botao"
          gatilho={
            <>
              {t('library.skills.add')}
              <Icon nome="baixo" tamanho={13} />
            </>
          }
          itens={[
            { rotulo: t('library.skills.fromGithub'), icone: 'link', faz: () => setOfGithub(true) },
            {
              rotulo: t('library.skills.import'),
              icone: 'download',
              faz: () => file.current?.click(),
            },
          ]}
        />
        <button
          ref={newButton}
          type="button"
          className="secoes-botao principal"
          onClick={() => setEditing('nova')}
        >
          {t('library.skills.new')}
        </button>
      </PageActions>
      <input
        ref={file}
        type="file"
        accept=".md,text/markdown"
        hidden
        aria-label={t('library.skills.import')}
        onChange={importing}
      />
      <div className="habilidades">
        {ofGithub && (
          <GithubSkills
            fecha={(msg) => {
              setOfGithub(false)
              if (msg) announce(msg)
              else {
                setNotice('')
                newButton.current?.focus()
              }
            }}
          />
        )}
        {notice && (
          <p ref={noticeLine} tabIndex={-1} role="status" className="papel-texto-pronto">
            {notice}
          </p>
        )}
        {error && <p className="erro-texto">{error}</p>}
        {editing && (
          <section className="cartao">
            <SkillEditor
              habilidade={editing === 'nova' ? null : editing}
              fecha={(msg) => {
                setEditing(null)
                if (msg) setNotice(msg)
              }}
            />
          </section>
        )}
        <ToReview
          activated={(h) => announce(t('library.skills.activated', { name: h.nome }))}
          discard={setDelete}
        />
        <section className="habilidades-time">
          <header>
            <h2>{t('library.skills.team')}</h2>
            <span>{t('library.skills.callHint')}</span>
          </header>
          <ul>
            {skills.map((h) => {
              const owner = panel.agentes.find((a) => a.id === h.agenteId)
              const usages =
                h.usos === 1
                  ? t('library.skills.uses.one', { n: h.usos })
                  : t('library.skills.uses.other', { n: h.usos })
              return (
                <li key={h.id} className="habilidade">
                  <div className="habilidade-topo">
                    <span className="habilidade-caixa" aria-hidden="true">
                      <Icon nome="raio" tamanho={16} />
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
                        { rotulo: t('library.skills.edit'), icone: 'lapis', faz: () => setEditing(h) },
                        {
                          rotulo: t('library.skills.downloadTitle'),
                          icone: 'download',
                          faz: () => download(`${h.nome}.SKILL.md`, forSkillMd(h)),
                        },
                        {
                          rotulo: t('library.skills.delete', { name: h.nome }),
                          icone: 'lixo',
                          perigo: true,
                          faz: () => setDelete(h),
                        },
                      ]}
                    />
                  </div>
                  <p>{h.descricao}</p>
                  {h.origem && <SkillOriginLink origem={h.origem} />}
                  <div className="habilidade-rodape">
                    <span>
                      <span>{usages} ·</span>
                      {owner ? (
                        <>
                          <Broto
                            cor={owner.cor}
                            agenteId={owner.id}
                            expressao={owner.expressao}
                            tamanho={16}
                          />
                          {t('library.skills.onlyAgent', { name: owner.nome })}
                        </>
                      ) : (
                        t('library.skills.anyAgent')
                      )}
                    </span>
                    <button type="button" className="habilidade-usar" onClick={() => use(h)}>
                      {t('library.skills.use')}
                    </button>
                  </div>
                </li>
              )
            })}
            <li>
              <button type="button" className="habilidade-ensinar" onClick={() => setEditing('nova')}>
                <strong>
                  <Icon nome="mais" tamanho={15} />
                  {t('library.skills.teach')}
                </strong>
                <span>{t('library.skills.teachHint')}</span>
              </button>
            </li>
          </ul>
        </section>
        {ready.length > 0 && (
          <section className="habilidades-prontas">
            <h2>{t('library.catalog.title')}</h2>
            <ul>
              {ready.map((h) => (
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
                      setError('')
                      try {
                        await api.criaHabilidade(ws, { ...h, agenteId: null })
                      } catch (x) {
                        setError((x as Error).message)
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
      {remove && (
        <Modal
          titulo={t(
            remove.estado === 'proposed' ? 'library.skills.discardQuestion' : 'library.skills.deleteQuestion',
            { name: remove.nome },
          )}
          texto={t(remove.estado === 'proposed' ? 'library.skills.discardText' : 'library.skills.deleteText')}
          fecha={() => setDelete(null)}
          rodape={
            <>
              <Button tipo="fantasma" onClick={() => setDelete(null)}>
                {t('library.skillEditor.cancel')}
              </Button>
              <Button
                tipo="perigo"
                onClick={() => {
                  api.apagaHabilidade(ws, remove.id)
                  setDelete(null)
                }}
              >
                {t(remove.estado === 'proposed' ? 'library.skills.discard' : 'library.skills.deleteTitle')}
              </Button>
            </>
          }
        />
      )}
    </>
  )
}

type GithubPreview = Awaited<ReturnType<typeof api.previaSkillsGithub>>

function GithubSkills({ fecha }: { fecha: (message: string) => void }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const [url, setUrl] = useState('')
  const [preview, setPreview] = useState<GithubPreview | null>(null)
  const [marcadas, setMarked] = useState<Set<string>>(new Set())
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEvent('janela', 'keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('.fundo-modal, .balao')) return
    fecha('')
  })
  const lookup = async (ev: FormEvent) => {
    ev.preventDefault()
    setError('')
    setPreview(null)
    setBusy(true)
    try {
      setPreview(await api.previaSkillsGithub(ws, url))
      setMarked(new Set())
    } catch (x) {
      setError((x as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const importing = async () => {
    if (!preview) return
    setError('')
    setBusy(true)
    try {
      const escolhidas = preview.skills
        .filter((s) => marcadas.has(s.caminho))
        .map((s) => ({ caminho: s.caminho, anexos: s.arquivos.slice(1).map((a) => a.caminho) }))
      const r = await api.importaSkillsGithub(ws, url, preview.sha, escolhidas)
      const prontas = r.criadas.filter((h) => h.estado !== 'proposed')
      const esperam = r.criadas.length - prontas.length
      const partes = [
        prontas.length === 1 && t('library.skills.imported', { name: prontas[0]?.nome ?? '' }),
        prontas.length > 1 && t('library.github.importedMany', { n: prontas.length }),
        esperam === 1 && t('library.skills.waiting.one', { n: esperam }),
        esperam > 1 && t('library.skills.waiting.other', { n: esperam }),
        r.puladas.length > 0 &&
          t('library.github.skipped', {
            list: r.puladas.map((p) => `/${p.nome} (${p.motivo})`).join('; '),
          }),
      ].filter(Boolean)
      fecha(partes.join(' ') || t('library.github.noneNew'))
    } catch (x) {
      setError((x as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const toggle = (path: string) =>
    setMarked((m) => {
      const n = new Set(m)
      if (n.has(path)) n.delete(path)
      else n.add(path)
      return n
    })
  return (
    <section className="cartao margem-baixo catalogo-habilidades">
      <div className="linha">
        <h2 className="espaco">{t('library.skills.fromGithub')}</h2>
        <Button tipo="fantasma" pequeno onClick={() => fecha('')}>
          {t('library.skills.closeText')}
        </Button>
      </div>
      <form className="linha" onSubmit={lookup}>
        <input
          className="espaco"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder={t('library.github.placeholder')}
          aria-label={t('library.github.link')}
          required
        />
        <Button tipo="secundario" pequeno icone="busca" type="submit" disabled={busy || !url.trim()}>
          {t('library.github.search')}
        </Button>
      </form>
      <p className="discreto">{t('library.github.hint')}</p>
      {error && <p className="erro-texto">{error}</p>}
      {preview && (
        <>
          {preview.comAppDoGithub && <p className="discreto">{t('library.github.readWithApp')}</p>}
          {preview.skills.length === 0 ? (
            <p className="discreto">{t('library.github.none', { source: preview.fonte })}</p>
          ) : (
            <ul className="loja-lista">
              {preview.skills.map((s) => (
                <GithubItem
                  key={s.caminho}
                  skill={s}
                  marked={marcadas.has(s.caminho)}
                  toggle={() => toggle(s.caminho)}
                />
              ))}
            </ul>
          )}
          {preview.falhas.length > 0 && (
            <p className="discreto">
              {t('library.github.failures', {
                list: preview.falhas.map((f) => `${f.caminho} (${f.motivo})`).join('; '),
              })}
            </p>
          )}
          {preview.cortadas > 0 && (
            <p className="discreto">{t('library.github.cut', { n: preview.cortadas })}</p>
          )}
          {preview.skills.length > 0 && (
            <div className="linha">
              <span className="espaco" />
              <Button
                tipo="principal"
                pequeno
                icone="download"
                disabled={busy || marcadas.size === 0}
                onClick={importing}
              >
                {marcadas.size === 0 && t('library.github.import.none')}
                {marcadas.size === 1 && t('library.github.import.one')}
                {marcadas.size > 1 && t('library.github.import.other', { n: marcadas.size })}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  )
}

export function SkillEditor({
  habilidade,
  fecha,
}: {
  habilidade: Skill | null
  fecha: (message?: string) => void
}) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agents = useEstado((e) => e.painel?.agentes) ?? []
  const [nome, setName] = useState(habilidade?.nome ?? '')
  const [title, setTitle] = useState(habilidade?.titulo ?? '')
  const [description, setDescription] = useState(habilidade?.descricao ?? '')
  const [instruction, setInstruction] = useState(habilidade?.instrucao ?? '')
  const [agentId, setAgentId] = useState(habilidade?.agenteId ?? '')
  const [error, setError] = useState('')
  const save = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    const d = {
      nome,
      titulo: title,
      descricao: description,
      instrucao: instruction,
      agenteId: agentId || null,
    }
    try {
      const h = habilidade ? await api.mudaHabilidade(ws, habilidade.id, d) : await api.criaHabilidade(ws, d)
      fecha(t('library.skillEditor.saved', { name: h.nome }))
    } catch (x) {
      setError((x as Error).message)
    }
  }
  return (
    <form className="nova-rotina" onSubmit={save}>
      <div className="grade-2">
        <Field rotulo={t('library.skillEditor.title')}>
          <input
            value={title}
            onChange={(e) => {
              setTitle(e.target.value)
              if (!habilidade && (!nome || nome === nameOf(title))) setName(nameOf(e.target.value))
            }}
            required
            placeholder={t('library.skillEditor.titlePlaceholder')}
          />
        </Field>
        <Field rotulo={t('library.skillEditor.shortcut')} dica={t('library.skillEditor.shortcutHint')}>
          <span className="campo-barra">
            <span aria-hidden="true">/</span>
            <input value={nome} onChange={(e) => setName(e.target.value)} required className="mono" />
          </span>
        </Field>
      </div>
      <Field rotulo={t('library.skillEditor.purpose')}>
        <input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={t('library.skillEditor.purposePlaceholder')}
        />
      </Field>
      <Field rotulo={t('library.skillEditor.steps')} dica={t('library.skillEditor.stepsHint')}>
        <textarea
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          required
          rows={6}
          placeholder={t('library.skillEditor.stepsPlaceholder')}
        />
      </Field>
      <Field rotulo={t('library.skillEditor.whoCanUse')}>
        <Choice
          rotulo={t('library.skillEditor.whoCanUse')}
          cheia
          valor={agentId}
          opcoes={[
            { valor: '', rotulo: t('library.skillEditor.anyAgent') },
            ...agents.map((a) => ({
              ...agentOption(a),
              rotulo: t('library.skillEditor.onlyAgent', { name: a.nome }),
            })),
          ]}
          muda={setAgentId}
        />
      </Field>
      {error && <p className="erro-texto">{error}</p>}
      <div className="linha">
        <span className="espaco" />
        <Button tipo="fantasma" onClick={() => fecha()}>
          {t('library.skillEditor.cancel')}
        </Button>
        <Button tipo="principal" type="submit" icone="ok">
          {t('library.skillEditor.save')}
        </Button>
      </div>
    </form>
  )
}

const nameOf = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)
