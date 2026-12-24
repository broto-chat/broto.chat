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
import { api, type TeamPreview } from '../../cliente/api'
import { go } from '../../cliente/route'
import { reload, useEstado } from '../../cliente/store'
import { type Key, useT } from '../../comum/i18n'
import { modelName } from '../../comum/Model'
import { useLoad } from '../../ganchos/load'
import { Button, Label, type Role, when } from '../../primitivas/base'
import { Choice } from '../../primitivas/Choice'
import { Icon } from '../../primitivas/Icon'
import { TopoAjustes } from './TopoAjustes'

function nomeDaOrigem(o: { app: string; nome: string }) {
  if (o.app === 'broto') return `broto.chat${o.nome ? ` (${o.nome})` : ''}`
  if (o.app === 'claude-code') return `Claude Code${o.nome ? ` (${o.nome})` : ''}`
  return o.nome || o.app
}

const TITULO_TIPO: Record<ItemType, Key> = {
  agente: 'settings.team.type.agente',
  habilidade: 'settings.team.type.habilidade',
  canal: 'settings.team.type.canal',
  rotina: 'settings.team.type.rotina',
  memoria: 'settings.team.type.memoria',
}

const ACAO: Record<TeamPlanItem['acao'], { texto: Key; papel: Role }> = {
  criar: { texto: 'settings.team.action.criar', papel: 'pronto' },
  atualizar: { texto: 'settings.team.action.atualizar', papel: 'agendado' },
  igual: { texto: 'settings.team.action.igual', papel: 'neutro' },
  pular: { texto: 'settings.team.action.pular', papel: 'atencao' },
}

function notas(t: ReturnType<typeof useT>['t'], i: TeamPlanItem) {
  const n: string[] = []
  if (i.motivo && i.acao === 'pular') n.push(REASON_LABEL[i.motivo])
  if (i.renomeado) n.push(t('settings.team.note.renamed', { nome: i.renomeado }))
  if (i.adotado) n.push(t('settings.team.note.adopted'))
  if (i.tipo === 'rotina' && i.desligada && i.acao === 'criar') n.push(t('settings.team.note.off'))
  if (i.segredoOculto) n.push(t('settings.team.note.secret'))
  if (i.cortado?.length) n.push(t('settings.team.note.cut', { campos: i.cortado.join(', ') }))
  return n.join(' · ')
}

const chave = (i: Pick<TeamPlanItem, 'tipo' | 'chave'>) => `${i.tipo}:${i.chave}`

export function TimeSecao() {
  const { t, plural } = useT()
  const ws = useEstado((e) => e.ws) as string
  const [arquivo, setArquivo] = useState<unknown>(null)
  const [nomeArquivo, setNomeArquivo] = useState('')
  const [previa, setPrevia] = useState<TeamPreview | null>(null)
  const [fora, setFora] = useState<Set<string>>(new Set())
  const [cerebro, setCerebro] = useState('')
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [arrastando, setArrastando] = useState(false)
  const [feito, setFeito] = useState<{ itens: TeamPlanItem[] } | null>(null)
  const [pacotes, setPacotes] = useState<{ app: string; ref: string; tipo: string; n: number; em: number }[]>(
    [],
  )

  useLoad(() => {
    if (!ws) return
    api
      .timesImportados(ws)
      .then((r) => setPacotes(r.pacotes))
      .catch(() => setPacotes([]))
  }, [ws])

  const carrega = async (obter: () => Promise<{ json: unknown; nome: string }>) => {
    setErro('')
    setAviso('')
    setFeito(null)
    setPrevia(null)
    setOcupado(true)
    try {
      const { json, nome } = await obter()
      const lido = readPackage(json)
      if (!lido.ok) throw new Error(lido.erro)
      const p = await api.previaTime(ws, json)
      setArquivo(json)
      setNomeArquivo(nome)
      setPrevia(p)
      setFora(new Set())
      setCerebro(`${p.cerebro.provedor}|${p.cerebro.modelo}`)
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  const le = (f: File) =>
    carrega(async () => {
      try {
        return { json: JSON.parse(await f.text()), nome: f.name }
      } catch {
        throw new Error(t('settings.team.notJson'))
      }
    })

  const lePasta = (lista: FileList) =>
    carrega(async () => {
      const todos = Array.from(lista)
      const raiz = todos[0]?.webkitRelativePath.split('/')[0] ?? 'projeto'
      const arquivos: ProjectFile[] = []
      for (const f of todos) {
        const caminho = f.webkitRelativePath.split('/').slice(1).join('/')
        if (!claudeCodePath(caminho) || f.size > 200_000) continue
        arquivos.push({ caminho, conteudo: await f.text() })
      }
      const pacote = claudeCodePackage(arquivos, { ref: raiz, nome: raiz })
      if (!pacote.agentes.length && !pacote.habilidades.length)
        throw new Error(t('settings.team.noClaudeCode'))
      return { json: pacote, nome: raiz }
    })

  const [link, setLink] = useState('')
  const leLink = () =>
    carrega(async () => {
      const r = await api.claudeCodeDoGithub(ws, link)
      if (r.cota) setAviso(plural('settings.team.quota', r.lidos))
      const nome = r.pacote.origem.ref
      return {
        json: r.pacote,
        nome: r.comAppDoGithub ? t('settings.team.readWithApp', { nome }) : nome,
      }
    })

  const solta = (e: DragEvent) => {
    e.preventDefault()
    setArrastando(false)
    const f = e.dataTransfer.files[0]
    if (f) le(f)
  }

  const grupos = useMemo(() => {
    if (!previa) return []
    const agentesFora = new Set([...fora].filter((k) => k.startsWith('agente:')).map((k) => k.slice(7)))
    const canaisFora = new Set([...fora].filter((k) => k.startsWith('canal:')).map((k) => k.slice(6)))
    const rotina = new Map(previa.pacote.rotinas.map((r) => [r.chave, r]))
    const memoria = new Map(previa.pacote.memorias.map((m) => [m.chave, m]))
    const depende = (i: TeamPlanItem) => {
      if (i.tipo === 'rotina') {
        const r = rotina.get(i.chave)
        if (r && agentesFora.has(r.agente)) return t('settings.team.dep.agent')
        if (r?.canal && canaisFora.has(r.canal)) return t('settings.team.dep.channel')
      }
      if (i.tipo === 'memoria') {
        const m = memoria.get(i.chave)
        if (m?.agente && agentesFora.has(m.agente)) return t('settings.team.dep.agent')
      }
      return ''
    }
    return TYPE_ORDER.map((tipo) => ({
      tipo,
      itens: previa.itens.filter((i) => i.tipo === tipo).map((i) => ({ i, depende: depende(i) })),
    })).filter((g) => g.itens.length)
  }, [previa, fora, t])

  const detalhe = (i: TeamPlanItem) => {
    if (!previa) return ''
    const p = previa.pacote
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
      const canal = r.canal ? p.canais.find((c) => c.chave === r.canal)?.nome : null
      const quando =
        r.quando === 'webhook'
          ? t('settings.team.detail.webhook')
          : r.quando === 'once'
            ? t('settings.team.detail.once')
            : explain(r.quando)
      const dono = p.agentes.find((a) => a.chave === r.agente)?.nome
      return [
        dono,
        quando,
        canal ? t('settings.team.detail.inChannel', { canal }) : t('settings.team.detail.direct'),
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

  const vem = (i: TeamPlanItem, depende: string) =>
    i.acao !== 'pular' && i.acao !== 'igual' && !fora.has(chave(i)) && !depende
  const total = grupos.flatMap((g) => g.itens).filter(({ i, depende }) => vem(i, depende)).length

  const alterna = (i: TeamPlanItem) =>
    setFora((f) => {
      const n = new Set(f)
      if (n.has(chave(i))) n.delete(chave(i))
      else n.add(chave(i))
      return n
    })
  const alternaGrupo = (tipo: ItemType, marcar: boolean) =>
    setFora((f) => {
      const n = new Set(f)
      for (const i of previa?.itens ?? [])
        if (i.tipo === tipo && i.acao !== 'pular' && i.acao !== 'igual') {
          if (marcar) n.delete(chave(i))
          else n.add(chave(i))
        }
      return n
    })

  const importa = async () => {
    if (!previa) return
    setErro('')
    setOcupado(true)
    try {
      const [provedor, modelo] = cerebro.split('|') as [Provider, string]
      const escolha = previa.itens.filter((i) => !fora.has(chave(i))).map(chave)
      const r = await api.importaTime(ws, arquivo, escolha, { provedor, modelo })
      setFeito(r)
      setPrevia(null)
      reload()
      api
        .timesImportados(ws)
        .then((x) => setPacotes(x.pacotes))
        .catch(() => {})
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  const opcoesCerebro = PROVIDERS.flatMap((p) =>
    p.modelos.map((m) => ({ valor: `${p.id}|${m}`, rotulo: `${modelName(p.id, m)} · ${p.nome}` })),
  )
  const quantos = (itens: TeamPlanItem[], acao: TeamPlanItem['acao']) =>
    itens.filter((i) => i.acao === acao).length

  return (
    <>
      <TopoAjustes titulo={t('settings.team.title')} texto={t('settings.team.hint')} />
      <section className="grupo-ajustes time-secao">
        <h3>{t('settings.team.bring')}</h3>
        {!previa && (
          <>
            <ol className="time-passos discreto">
              <li>{t('settings.team.step1')}</li>
              <li>{t('settings.team.step2')}</li>
              <li>{t('settings.team.step3')}</li>
            </ol>
            <label
              className={`time-soltar ${arrastando ? 'arrastando' : ''}`}
              onDragOver={(e) => {
                e.preventDefault()
                setArrastando(true)
              }}
              onDragLeave={() => setArrastando(false)}
              onDrop={solta}
            >
              <Icon nome="download" tamanho={22} />
              <span className="item-nome">
                {ocupado ? t('settings.team.reading') : t('settings.team.drop')}
              </span>
              <span className="item-sub">{t('settings.team.orClick')}</span>
              <input
                type="file"
                accept="application/json,.json"
                className="time-arquivo"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) le(f)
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
                leLink()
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
              <Button
                tipo="secundario"
                pequeno
                icone="busca"
                type="submit"
                disabled={ocupado || !link.trim()}
              >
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
                    if (e.target.files?.length) lePasta(e.target.files)
                    e.target.value = ''
                  }}
                />
              </label>
            </form>
            {erro && (
              <p className="erro-texto" role="alert">
                {erro}
              </p>
            )}
          </>
        )}

        {aviso && (
          <p className="discreto" role="status">
            {aviso}
          </p>
        )}

        {erro && previa && (
          <p className="erro-texto" role="alert">
            {erro}
          </p>
        )}

        {previa && (
          <div className="time-previa" aria-live="polite">
            <div className="time-cabeca">
              <div className="item-textos">
                <span className="item-nome">
                  {t('settings.team.from', { origem: nomeDaOrigem(previa.origem) })}
                </span>
                <span className="item-sub">
                  {t('settings.team.summary', {
                    arquivo: nomeArquivo,
                    novos: quantos(previa.itens, 'criar'),
                    atualizar: quantos(previa.itens, 'atualizar'),
                    iguais: quantos(previa.itens, 'igual'),
                  })}
                </span>
              </div>
              <Button tipo="secundario" pequeno onClick={() => setPrevia(null)}>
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
                valor={cerebro}
                muda={setCerebro}
                opcoes={opcoesCerebro}
              />
            </div>

            {grupos.map((g) => {
              const marcaveis = g.itens.filter(({ i }) => i.acao !== 'pular' && i.acao !== 'igual')
              const todos = marcaveis.every(({ i }) => !fora.has(chave(i)))
              return (
                <div key={g.tipo} className="time-grupo">
                  <div className="time-grupo-topo">
                    <h4>
                      {t(TITULO_TIPO[g.tipo])} <span className="discreto">{g.itens.length}</span>
                    </h4>
                    {marcaveis.length > 1 && (
                      <button
                        type="button"
                        className="link-botao pequeno"
                        onClick={() => alternaGrupo(g.tipo, !todos)}
                      >
                        {todos ? t('settings.team.unmarkAll') : t('settings.team.markAll')}
                      </button>
                    )}
                  </div>
                  <ul className="lista-ajustes">
                    {g.itens.map(({ i, depende }) => {
                      const marcavel = i.acao !== 'pular' && i.acao !== 'igual'
                      const marcado = marcavel && !fora.has(chave(i)) && !depende
                      const acao = depende ? ACAO.pular : ACAO[i.acao]
                      const nota = [detalhe(i), depende || notas(t, i)].filter(Boolean).join(' · ')
                      return (
                        <li key={chave(i)} className={`linha-ajuste time-item ${marcado ? '' : 'apagado'}`}>
                          <button
                            type="button"
                            aria-pressed={marcado}
                            aria-label={t('settings.team.bringItem', { nome: i.rotulo })}
                            disabled={!marcavel || Boolean(depende)}
                            className={`time-marca ${marcado ? 'marcada' : ''}`}
                            onClick={() => alterna(i)}
                          >
                            {marcado && <Icon nome="ok" tamanho={12} />}
                          </button>
                          <div className="item-textos">
                            <span className="item-nome">{i.renomeado ?? i.rotulo}</span>
                            {nota && <span className="item-sub">{nota}</span>}
                          </div>
                          <Label papel={acao.papel}>{t(acao.texto)}</Label>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )
            })}

            {previa.deFora.length > 0 && (
              <div className="time-grupo">
                <h4>
                  {t('settings.team.configureHere')} <span className="discreto">{previa.deFora.length}</span>
                </h4>
                <ul className="lista-ajustes">
                  {previa.deFora.map((d) => (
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
              <Button tipo="principal" onClick={importa} disabled={ocupado || total === 0}>
                {ocupado ? t('settings.team.importing') : plural('settings.team.import', total)}
              </Button>
              <Button tipo="secundario" onClick={() => setPrevia(null)}>
                {t('settings.team.cancel')}
              </Button>
            </div>
          </div>
        )}

        {feito && (
          <div className="time-feito" role="status">
            <Icon nome="ok" tamanho={18} />
            <div className="item-textos">
              <span className="item-nome">
                {t('settings.team.done', {
                  criados: quantos(feito.itens, 'criar'),
                  atualizados: quantos(feito.itens, 'atualizar'),
                })}
              </span>
              {feito.itens.some((i) => i.motivo === 'falhou') && (
                <span className="item-sub">
                  {t('settings.team.failed', {
                    itens: feito.itens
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

        {pacotes.length > 0 && (
          <div className="time-grupo">
            <h4>{t('settings.team.already')}</h4>
            <ul className="lista-ajustes">
              {[...new Set(pacotes.map((p) => `${p.app}|${p.ref}`))].map((k) => {
                const doPacote = pacotes.filter((p) => `${p.app}|${p.ref}` === k)
                const n = (tipo: string) => doPacote.find((p) => p.tipo === tipo)?.n ?? 0
                const app = doPacote[0]?.app ?? ''
                return (
                  <li key={k} className="linha-ajuste">
                    <div className="item-textos">
                      <span className="item-nome">{nomeDaOrigem({ app, nome: '' })}</span>
                      <span className="item-sub">
                        {t('settings.team.counts', {
                          agentes: n('agente'),
                          canais: n('canal'),
                          rotinas: n('rotina'),
                          habilidades: n('habilidade'),
                          quando: when(Math.max(...doPacote.map((p) => p.em))),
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
            <a className="botao botao-secundario botao-p" href={api.urlExportarTime(ws)} download>
              <Icon nome="download" tamanho={14} /> {t('settings.team.download')}
            </a>
          </div>
        </div>
      </section>
    </>
  )
}
