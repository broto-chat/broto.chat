import {
  accessSummary,
  claudeCodePackage,
  claudeCodePath,
  type ItemType,
  outsideReasonText,
  PROVIDERS,
  type ProjectFile,
  type Provider,
  REASON_LABEL,
  readPackage,
  type TeamPlanItem,
  TYPE_ORDER,
} from '@broto/types'
import { explain } from '@broto/types/cron'
import { type DragEvent, useMemo, useState } from 'react'
import { api, type TeamPreview } from '../../client/api'
import { go } from '../../client/route'
import { reload, useAppState } from '../../client/store'
import { type Key, useT } from '../../common/i18n'
import { modelName } from '../../common/Model'
import { useLoad } from '../../hooks/load'
import { Button, Label, type Role, when } from '../../primitives/base'
import { Choice } from '../../primitives/Choice'
import { Icon } from '../../primitives/Icon'
import { SettingsTop } from './SettingsTop'

function originName(o: { app: string; nome: string }) {
  if (o.app === 'broto') return `broto.chat${o.nome ? ` (${o.nome})` : ''}`
  if (o.app === 'claude-code') return `Claude Code${o.nome ? ` (${o.nome})` : ''}`
  return o.nome || o.app
}

const TYPE_TITLE: Record<ItemType, Key> = {
  agente: 'settings.team.type.agente',
  habilidade: 'settings.team.type.habilidade',
  canal: 'settings.team.type.canal',
  rotina: 'settings.team.type.rotina',
  memoria: 'settings.team.type.memoria',
}

const ACTION: Record<TeamPlanItem['acao'], { texto: Key; papel: Role }> = {
  criar: { texto: 'settings.team.action.criar', papel: 'pronto' },
  atualizar: { texto: 'settings.team.action.atualizar', papel: 'agendado' },
  igual: { texto: 'settings.team.action.igual', papel: 'neutro' },
  pular: { texto: 'settings.team.action.pular', papel: 'atencao' },
}

function notes(t: ReturnType<typeof useT>['t'], i: TeamPlanItem) {
  const n: string[] = []
  if (i.motivo && i.acao === 'pular') n.push(REASON_LABEL[i.motivo])
  if (i.renomeado) n.push(t('settings.team.note.renamed', { nome: i.renomeado }))
  if (i.adotado) n.push(t('settings.team.note.adopted'))
  if (i.tipo === 'rotina' && i.desligada && i.acao === 'criar') n.push(t('settings.team.note.off'))
  if (i.segredoOculto) n.push(t('settings.team.note.secret'))
  if (i.cortado?.length) n.push(t('settings.team.note.cut', { campos: i.cortado.join(', ') }))
  return n.join(' · ')
}

const key = (i: Pick<TeamPlanItem, 'tipo' | 'chave'>) => `${i.tipo}:${i.chave}`

export function TeamSection() {
  const { t, plural } = useT()
  const ws = useAppState((e) => e.ws) as string
  const canExport = useAppState((e) => e.painel?.permissoes.includes('workspace.ajustes') ?? false)
  const [file, setFile] = useState<unknown>(null)
  const [fileName, setFileName] = useState('')
  const [preview, setPreview] = useState<TeamPreview | null>(null)
  const [outside, setOutside] = useState<Set<string>>(new Set())
  const [brain, setBrain] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [taking, setTaking] = useState(false)
  const [hidden, setHidden] = useState(0)
  const [takeError, setTakeError] = useState('')
  const [dragging, setDragging] = useState(false)
  const [done, setDone] = useState<{ itens: TeamPlanItem[] } | null>(null)
  const [packages, setPackages] = useState<
    { app: string; ref: string; tipo: string; n: number; em: number }[]
  >([])

  useLoad(() => {
    if (!ws) return
    api
      .timesImportados(ws)
      .then((r) => setPackages(r.pacotes))
      .catch(() => setPackages([]))
  }, [ws])

  const load = async (get: () => Promise<{ json: unknown; nome: string }>) => {
    setError('')
    setNotice('')
    setDone(null)
    setPreview(null)
    setBusy(true)
    try {
      const { json, nome } = await get()
      const lido = readPackage(json)
      if (!lido.ok) throw new Error(lido.erro)
      const p = await api.previaTime(ws, json)
      setFile(json)
      setFileName(nome)
      setPreview(p)
      setOutside(new Set())
      setBrain(`${p.cerebro.provedor}|${p.cerebro.modelo}`)
    } catch (x) {
      setError((x as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const read = (f: File) =>
    load(async () => {
      try {
        return { json: JSON.parse(await f.text()), nome: f.name }
      } catch {
        throw new Error(t('settings.team.notJson'))
      }
    })

  const readFolder = (list: FileList) =>
    load(async () => {
      const all = Array.from(list)
      const root = all[0]?.webkitRelativePath.split('/')[0] ?? 'projeto'
      const files: ProjectFile[] = []
      for (const f of all) {
        const path = f.webkitRelativePath.split('/').slice(1).join('/')
        if (!claudeCodePath(path) || f.size > 200_000) continue
        files.push({ caminho: path, conteudo: await f.text() })
      }
      const bundle = claudeCodePackage(files, { ref: root, nome: root })
      if (!bundle.agentes.length && !bundle.habilidades.length)
        throw new Error(t('settings.team.noClaudeCode'))
      return { json: bundle, nome: root }
    })

  const [link, setLink] = useState('')
  const readLink = () =>
    load(async () => {
      const r = await api.claudeCodeDoGithub(ws, link)
      if (r.cota) setNotice(plural('settings.team.quota', r.lidos))
      const nome = r.pacote.origem.ref
      return {
        json: r.pacote,
        nome: r.comAppDoGithub ? t('settings.team.readWithApp', { nome }) : nome,
      }
    })

  const take = async () => {
    setTakeError('')
    setHidden(0)
    setTaking(true)
    try {
      setHidden(await api.baixaTime(ws))
    } catch (x) {
      setTakeError((x as Error).message)
    } finally {
      setTaking(false)
    }
  }

  const drop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    const f = e.dataTransfer.files[0]
    if (f) read(f)
  }

  const groups = useMemo(() => {
    if (!preview) return []
    const outsideAgents = new Set([...outside].filter((k) => k.startsWith('agente:')).map((k) => k.slice(7)))
    const outsideChannels = new Set([...outside].filter((k) => k.startsWith('canal:')).map((k) => k.slice(6)))
    const routine = new Map(preview.pacote.rotinas.map((r) => [r.chave, r]))
    const memory = new Map(preview.pacote.memorias.map((m) => [m.chave, m]))
    const depend = (i: TeamPlanItem) => {
      if (i.tipo === 'rotina') {
        const r = routine.get(i.chave)
        if (r && outsideAgents.has(r.agente)) return t('settings.team.dep.agent')
        if (r?.canal && outsideChannels.has(r.canal)) return t('settings.team.dep.channel')
      }
      if (i.tipo === 'memoria') {
        const m = memory.get(i.chave)
        if (m?.agente && outsideAgents.has(m.agente)) return t('settings.team.dep.agent')
      }
      return ''
    }
    return TYPE_ORDER.map((type) => ({
      tipo: type,
      itens: preview.itens.filter((i) => i.tipo === type).map((i) => ({ i, depende: depend(i) })),
    })).filter((g) => g.itens.length)
  }, [preview, outside, t])

  const detail = (i: TeamPlanItem) => {
    if (!preview) return ''
    const p = preview.pacote
    if (i.tipo === 'agente') {
      const a = p.agentes.find((x) => x.chave === i.chave)
      return [
        a?.funcao,
        a?.principal ? t('settings.team.detail.leader') : '',
        accessSummary(a?.acessos),
        a?.modelo ?? '',
      ]
        .filter(Boolean)
        .join(' · ')
    }
    if (i.tipo === 'rotina') {
      const r = p.rotinas.find((x) => x.chave === i.chave)
      if (!r) return ''
      const channel = r.canal ? p.canais.find((c) => c.chave === r.canal)?.nome : null
      const quando =
        r.quando === 'webhook'
          ? t('settings.team.detail.webhook')
          : r.quando === 'once'
            ? t('settings.team.detail.once')
            : explain(r.quando)
      const owner = p.agentes.find((a) => a.chave === r.agente)?.nome
      return [
        owner,
        quando,
        channel ? t('settings.team.detail.inChannel', { canal: channel }) : t('settings.team.detail.direct'),
      ]
        .filter(Boolean)
        .join(' · ')
    }
    if (i.tipo === 'canal') {
      const c = p.canais.find((x) => x.chave === i.chave)
      return c ? plural('settings.team.detail.channelAgents', c.agentes.length) : ''
    }
    if (i.tipo === 'memoria') {
      const m = p.memorias.find((x) => x.chave === i.chave)
      return m?.agente
        ? t('settings.team.detail.memoryOf', {
            nome: p.agentes.find((a) => a.chave === m.agente)?.nome ?? t('settings.team.detail.anAgent'),
          })
        : t('settings.team.detail.teamBrain')
    }
    return ''
  }

  const comes = (i: TeamPlanItem, depend: string) =>
    i.acao !== 'pular' && i.acao !== 'igual' && !outside.has(key(i)) && !depend
  const total = groups.flatMap((g) => g.itens).filter(({ i, depende }) => comes(i, depende)).length

  const toggle = (i: TeamPlanItem) =>
    setOutside((f) => {
      const n = new Set(f)
      if (n.has(key(i))) n.delete(key(i))
      else n.add(key(i))
      return n
    })
  const toggleGroup = (type: ItemType, mark: boolean) =>
    setOutside((f) => {
      const n = new Set(f)
      for (const i of preview?.itens ?? [])
        if (i.tipo === type && i.acao !== 'pular' && i.acao !== 'igual') {
          if (mark) n.delete(key(i))
          else n.add(key(i))
        }
      return n
    })

  const importing = async () => {
    if (!preview) return
    setError('')
    setBusy(true)
    try {
      const [provider, model] = brain.split('|') as [Provider, string]
      const choice = preview.itens.filter((i) => !outside.has(key(i))).map(key)
      const r = await api.importaTime(ws, file, choice, { provedor: provider, modelo: model })
      setDone(r)
      setPreview(null)
      reload()
      api
        .timesImportados(ws)
        .then((x) => setPackages(x.pacotes))
        .catch(() => {})
    } catch (x) {
      setError((x as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const brainOptions = PROVIDERS.flatMap((p) =>
    p.modelos.map((m) => ({ valor: `${p.id}|${m}`, rotulo: `${modelName(p.id, m)} · ${p.nome}` })),
  )
  const count = (items: TeamPlanItem[], action: TeamPlanItem['acao']) =>
    items.filter((i) => i.acao === action).length

  return (
    <>
      <SettingsTop titulo={t('settings.team.title')} texto={t('settings.team.hint')} />
      <section className="grupo-ajustes time-secao">
        <h3>{t('settings.team.bring')}</h3>
        {!preview && (
          <>
            <ol className="time-passos discreto">
              <li>{t('settings.team.step1')}</li>
              <li>{t('settings.team.step2')}</li>
              <li>{t('settings.team.step3')}</li>
            </ol>
            <label
              className={`time-soltar ${dragging ? 'arrastando' : ''}`}
              onDragOver={(e) => {
                e.preventDefault()
                setDragging(true)
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={drop}
            >
              <Icon nome="download" tamanho={22} />
              <span className="item-nome">{busy ? t('settings.team.reading') : t('settings.team.drop')}</span>
              <span className="item-sub">{t('settings.team.orClick')}</span>
              <input
                type="file"
                accept="application/json,.json"
                className="time-arquivo"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) read(f)
                  e.target.value = ''
                }}
              />
            </label>

            <h3>{t('settings.team.claudeCode.title')}</h3>
            <p className="discreto">{t('settings.team.claudeCode.hint')}</p>
            <form
              className="linha"
              onSubmit={(e) => {
                e.preventDefault()
                readLink()
              }}
            >
              <input
                className="espaco"
                value={link}
                onChange={(e) => setLink(e.target.value)}
                placeholder={t('settings.team.link.placeholder')}
                aria-label={t('settings.team.link.label')}
                required
              />
              <Button tipo="secundario" pequeno icone="busca" type="submit" disabled={busy || !link.trim()}>
                {t('settings.team.readGithub')}
              </Button>
              <label className="botao botao-fantasma botao-p time-pasta">
                <Icon nome="pasta" tamanho={14} />
                {t('settings.team.pickFolder')}
                <input
                  type="file"
                  className="time-arquivo"
                  {...{ webkitdirectory: '', directory: '' }}
                  multiple
                  onChange={(e) => {
                    if (e.target.files?.length) readFolder(e.target.files)
                    e.target.value = ''
                  }}
                />
              </label>
            </form>
            {error && (
              <p className="erro-texto" role="alert">
                {error}
              </p>
            )}
          </>
        )}

        {notice && (
          <p className="discreto" role="status">
            {notice}
          </p>
        )}

        {error && preview && (
          <p className="erro-texto" role="alert">
            {error}
          </p>
        )}

        {preview && (
          <div className="time-previa" aria-live="polite">
            <div className="time-cabeca">
              <div className="item-textos">
                <span className="item-nome">
                  {t('settings.team.from', { origem: originName(preview.origem) })}
                </span>
                <span className="item-sub">
                  {t('settings.team.summary', {
                    arquivo: fileName,
                    novos: count(preview.itens, 'criar'),
                    atualizar: count(preview.itens, 'atualizar'),
                    iguais: count(preview.itens, 'igual'),
                  })}
                </span>
              </div>
              <Button tipo="secundario" pequeno onClick={() => setPreview(null)}>
                {t('settings.team.another')}
              </Button>
            </div>

            <div className="linha-ajuste">
              <div className="item-textos">
                <span className="item-nome">{t('settings.team.brain.title')}</span>
                <span className="item-sub">{t('settings.team.brain.hint')}</span>
              </div>
              <Choice
                rotulo={t('settings.team.brain.title')}
                valor={brain}
                muda={setBrain}
                opcoes={brainOptions}
              />
            </div>

            {groups.map((g) => {
              const markable = g.itens.filter(({ i }) => i.acao !== 'pular' && i.acao !== 'igual')
              const all = markable.every(({ i }) => !outside.has(key(i)))
              return (
                <div key={g.tipo} className="time-grupo">
                  <div className="time-grupo-topo">
                    <h4>
                      {t(TYPE_TITLE[g.tipo])} <span className="discreto">{g.itens.length}</span>
                    </h4>
                    {markable.length > 1 && (
                      <button
                        type="button"
                        className="link-botao pequeno"
                        onClick={() => toggleGroup(g.tipo, !all)}
                      >
                        {all ? t('settings.team.unmarkAll') : t('settings.team.markAll')}
                      </button>
                    )}
                  </div>
                  <ul className="lista-ajustes">
                    {g.itens.map(({ i, depende }) => {
                      const marcavel = i.acao !== 'pular' && i.acao !== 'igual'
                      const marked = marcavel && !outside.has(key(i)) && !depende
                      const action = depende ? ACTION.pular : ACTION[i.acao]
                      const note = [detail(i), depende || notes(t, i)].filter(Boolean).join(' · ')
                      return (
                        <li key={key(i)} className={`linha-ajuste time-item ${marked ? '' : 'apagado'}`}>
                          <button
                            type="button"
                            aria-pressed={marked}
                            aria-label={t('settings.team.bringItem', { nome: i.rotulo })}
                            disabled={!marcavel || Boolean(depende)}
                            className={`time-marca ${marked ? 'marcada' : ''}`}
                            onClick={() => toggle(i)}
                          >
                            {marked && <Icon nome="ok" tamanho={12} />}
                          </button>
                          <div className="item-textos">
                            <span className="item-nome">{i.renomeado ?? i.rotulo}</span>
                            {note && <span className="item-sub">{note}</span>}
                          </div>
                          <Label papel={action.papel}>{t(action.texto)}</Label>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )
            })}

            {preview.deFora.length > 0 && (
              <div className="time-grupo">
                <h4>
                  {t('settings.team.configureHere')} <span className="discreto">{preview.deFora.length}</span>
                </h4>
                <ul className="lista-ajustes">
                  {preview.deFora.map((d) => (
                    <li key={`${d.tipo}:${d.rotulo}`} className="linha-ajuste">
                      <div className="item-textos">
                        <span className="item-nome">{outsideReasonText(d.rotulo)}</span>
                        <span className="item-sub">{outsideReasonText(d.motivo)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <p className="discreto pequeno">{t('settings.team.notIncluded')}</p>
            <div className="time-acoes">
              <Button tipo="principal" onClick={importing} disabled={busy || total === 0}>
                {busy ? t('settings.team.importing') : plural('settings.team.import', total)}
              </Button>
              <Button tipo="secundario" onClick={() => setPreview(null)}>
                {t('settings.team.cancel')}
              </Button>
            </div>
          </div>
        )}

        {done && (
          <div className="time-feito" role="status">
            <Icon nome="ok" tamanho={18} />
            <div className="item-textos">
              <span className="item-nome">
                {t('settings.team.done', {
                  criados: count(done.itens, 'criar'),
                  atualizados: count(done.itens, 'atualizar'),
                })}
              </span>
              {done.itens.some((i) => i.motivo === 'falhou') && (
                <span className="item-sub">
                  {t('settings.team.failed', {
                    itens: done.itens
                      .filter((i) => i.motivo === 'falhou')
                      .map((i) => i.rotulo)
                      .join(', '),
                  })}
                </span>
              )}
            </div>
            <Button tipo="secundario" pequeno onClick={() => go(`/w/${ws}/equipe`)}>
              {t('settings.team.seeTeam')}
            </Button>
          </div>
        )}

        {packages.length > 0 && (
          <div className="time-grupo">
            <h4>{t('settings.team.already')}</h4>
            <ul className="lista-ajustes">
              {[...new Set(packages.map((p) => `${p.app}|${p.ref}`))].map((k) => {
                const ofPackage = packages.filter((p) => `${p.app}|${p.ref}` === k)
                const n = (type: string) => ofPackage.find((p) => p.tipo === type)?.n ?? 0
                const app = ofPackage[0]?.app ?? ''
                return (
                  <li key={k} className="linha-ajuste">
                    <div className="item-textos">
                      <span className="item-nome">{originName({ app, nome: '' })}</span>
                      <span className="item-sub">
                        {t('settings.team.counts', {
                          agentes: n('agente'),
                          canais: n('canal'),
                          rotinas: n('rotina'),
                          habilidades: n('habilidade'),
                          quando: when(Math.max(...ofPackage.map((p) => p.em))),
                        })}
                      </span>
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        <h3>{t('settings.team.take')}</h3>
        <div className="lista-ajustes">
          <div className="linha-ajuste">
            <div className="item-textos">
              <span className="item-nome">{t('settings.team.download.title')}</span>
              <span className="item-sub">{t('settings.team.download.hint')}</span>
            </div>
            {canExport ? (
              <Button tipo="secundario" pequeno icone="download" onClick={take} disabled={taking}>
                {t('settings.team.download')}
              </Button>
            ) : (
              <span className="discreto pequeno">{t('settings.team.download.askManager')}</span>
            )}
          </div>
        </div>
        {hidden > 0 && (
          <p className="discreto" role="status">
            {plural('settings.team.download.hidden', hidden)}
          </p>
        )}
        {takeError && (
          <p className="erro-texto" role="alert">
            {takeError}
          </p>
        )}
      </section>
    </>
  )
}
