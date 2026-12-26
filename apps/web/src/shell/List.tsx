import type { Agent, Conversation } from '@broto/types'
import { useMemo, useState } from 'react'
import { api } from '../client/api'
import { useListDrafts } from '../client/deviceDraft'
import { reload, toggleConversation, useAppState } from '../client/store'
import { type Key, useT } from '../common/i18n'
import { paused, rollbackWhen } from '../common/paused'
import { FUNCTIONS } from '../functions/index'
import { useMedia } from '../hooks/dom'
import { usePreference } from '../hooks/preference'
import { Broto } from '../primitives/Broto'
import { Icon } from '../primitives/Icon'
import { Menu } from '../primitives/Menu'
import { DEFAULT_PROFILE, ProfileIcon, readProfile } from '../primitives/ProfileIcon'
import { ItemWithPointer } from '../primitives/pointer'
import { DiskCard } from './DiskCard'
import { type Group, groupLateral, type Pedido, pedidosPorAgente } from './listGroup'
import { MenuAccount } from './MenuAccount'
import { WorkspaceSelector } from './Workspaces'

interface Item {
  chave: string
  agente?: Agent
  conversa?: Conversation
  em: number
}

const busyAgent = (e?: string) => e === 'thinking' || e === 'working'

const REQUEST_PHRASE: Record<Pedido, Key> = {
  aprovacao: 'shell.list.needsOk',
  pergunta: 'shell.list.askedQuestion',
  proposta: 'shell.list.hasProposal',
  revisao: 'shell.list.waitingReview',
  falha: 'shell.list.somethingFailed',
}

export interface MainMenuItem {
  chave: string
  icone: string
  rotulo: string
  rota: string
  ativo: boolean
  pede?: number
  vivo?: boolean
}

const FOOTER = FUNCTIONS.flatMap((f) => f.rodapeDaLista ?? []).map((Footer, i) => ({
  chave: `rodape-${i}`,
  Rodape: Footer,
}))

export function LateralList({
  compacta,
  conversaAberta,
  paginas,
  ir,
  buscar,
  novoAgente,
  alternaCompacta,
  atalhos,
}: {
  compacta: boolean
  conversaAberta: string | null
  paginas: MainMenuItem[]
  ir: (c: string) => void
  buscar: () => void
  novoAgente: () => void
  alternaCompacta: () => void
  atalhos: () => void
}) {
  const { t, plural } = useT()
  const phone = useMedia('(max-width: 63.99rem)')
  const panel = useAppState((e) => e.painel)
  const account = useAppState((e) => e.conta)
  const runs = useAppState((e) => e.execucoes)
  const inbox = useAppState((e) => e.caixa)
  const preferences = useAppState((e) => e.prefs)
  const listDrafts = useListDrafts(account?.pessoa?.id, panel?.workspace.id)
  const [file, setFile] = useState(false)
  const [menuAccount, setMenuAccount] = useState(false)
  const [menuItem, setMenuItem] = useState<string | null>(null)
  const [rename, setRename] = useState<{ id: string; nome: string } | null>(null)
  const [remove, setDelete] = useState<string | null>(null)
  const [createChannel, setCreateChannel] = useState(false)
  const [channelName, setChannelName] = useState('')
  const [recolhidos, setCollapsed] = usePreference<string[]>('lista-recolhidos', [])

  const items = useMemo(() => {
    if (!panel) return null
    return [
      ...panel.agentes.map((a) => {
        const c = panel.conversas.find((x) => x.tipo === 'direct' && x.agenteId === a.id)
        return {
          chave: a.id,
          agente: a,
          ...(c ? { conversa: c } : {}),
          em: c?.ultimaEm ?? a.criadoEm,
        } as Item
      }),
      ...panel.conversas
        .filter((c) => c.tipo === 'channel')
        .map((c) => ({ chave: c.id, conversa: c, em: c.ultimaEm ?? c.criadoEm }) as Item),
    ].sort((x, y) => y.em - x.em)
  }, [panel])
  if (!panel || !items || !account?.pessoa) return null
  const ws = panel.workspace.id
  const eu = account.pessoa.id

  const pinned = new Set(preferences?.conversas.fixadas ?? [])
  const silenciadas = new Set(preferences?.conversas.silenciadas ?? [])
  const archived = new Set(preferences?.conversas.arquivadas ?? [])
  const seeingFile = file && archived.size > 0
  const visible = items.filter((i) => archived.has(i.chave) === seeingFile)
  const requests = pedidosPorAgente(inbox?.itens, panel.aprovacoes)
  const workOf = (a: Agent) =>
    Object.values(runs).find((e) => e.agenteId === a.id && (e.estado === 'running' || e.estado === 'queued'))
  const busy = new Set(panel.agentes.filter((a) => workOf(a) || busyAgent(a.estado)).map((a) => a.id))
  const groups = groupLateral(visible, {
    setores: panel.setores,
    pedidos: requests,
    ocupados: busy,
    fixadas: [...pinned],
  })
  const recolhido = new Set(recolhidos)
  const toggleGroup = (key: string) =>
    setCollapsed((r) => (r.includes(key) ? r.filter((x) => x !== key) : [...r, key]))

  const doOpen = async (i: Item) => {
    if (i.conversa) return ir(`/c/${i.conversa.id}`)
    if (!i.agente) return
    const c = await api.conversaCom(ws, i.agente.id)
    ir(`/c/${c.id}`)
  }

  const line = (i: Item, g: Group<Item>) => {
    const a = i.agente
    const c = i.conversa
    const sel = Boolean(c && c.id === conversaAberta)
    const mudo = silenciadas.has(i.chave)
    const not = mudo ? 0 : (c?.naoLidas ?? 0)
    const request = a ? requests.get(a.id) : undefined
    const work = a ? workOf(a) : undefined
    const pause = work && paused(work)
    const draft = !request && c && !sel ? listDrafts.get(c.id) : undefined
    const nome = a?.nome ?? c?.nome ?? ''
    const sleep = a?.estado === 'sleeping' || a?.pausado
    const legenda = request
      ? t(REQUEST_PHRASE[request])
      : work && pause
        ? t('shell.list.paused', { when: rollbackWhen(work, panel.workspace.ajustes.fuso) })
        : work
          ? work.passos.at(-1)?.texto.replace(/`/g, '') || t('shell.list.working')
          : a?.pausado
            ? t('shell.list.pausedBadge')
            : (a?.funcao ?? '')
    const summary = c?.previa
      ? `${c.previa.autorTipo === 'person' && c.previa.autorId === eu ? `${t('shell.list.you')} ` : ''}${c.previa.texto}`
      : (c?.descricao ?? '')
    const open = menuItem === i.chave
    return (
      <ItemWithPointer
        key={i.chave}
        agenteId={a?.id}
        expressao={a?.expressao}
        ocupado={busyAgent(a?.estado)}
        className={`lat-li ${open ? 'com-menu' : ''}`}
      >
        <button
          type="button"
          className={`lat-item ${a ? 'agente' : 'canal'} ${sel ? 'sel' : ''} ${request ? 'pede' : ''} ${not ? 'nao-lida' : ''} ${sleep ? 'dorme' : ''}`}
          aria-label={a ? (compacta ? nome : undefined) : `#${nome}`}
          title={compacta ? nome : summary || undefined}
          onClick={() => doOpen(i)}
          onContextMenu={(e) => {
            e.preventDefault()
            setMenuItem(i.chave)
          }}
        >
          {a ? (
            <span className="lat-avatar">
              <Broto
                cor={a.cor}
                estado={a.estado}
                expressao={a.expressao}
                agenteId={a.id}
                tamanho={phone ? 38 : 26}
              />
            </span>
          ) : (
            <span className="lat-hash" aria-hidden="true">
              #
            </span>
          )}
          <span className="lat-textos">
            <span className="lat-nome">
              <span>{nome}</span>
              {mudo && <Icon nome="mudo" tamanho={11} />}
            </span>
            {a && (
              <span className="lat-legenda">{draft ? `${t('shell.list.draft')} ${draft}` : legenda}</span>
            )}
          </span>
          {request ? (
            <span className="lat-ponto precisa" title={t('shell.list.needsYou')} />
          ) : not > 0 ? (
            <span className="lat-novas">{not}</span>
          ) : g.marca === 'trabalhando' ? (
            <span className="lat-ponto trabalhando" />
          ) : null}
        </button>
        <Menu
          rotulo={t('shell.list.options', { name: nome })}
          classeBase="lat-mais"
          aberto={open}
          aoMudar={(v) => setMenuItem(v ? i.chave : null)}
          itens={[
            {
              rotulo: pinned.has(i.chave) ? t('shell.list.unpin') : t('shell.list.pin'),
              icone: 'fixar',
              faz: () => toggleConversation('fixadas', i.chave),
            },
            {
              rotulo: mudo ? t('shell.list.unmute') : t('shell.list.mute'),
              icone: 'mudo',
              faz: () => toggleConversation('silenciadas', i.chave),
            },
            ...(c && not > 0
              ? [
                  {
                    rotulo: t('shell.list.markRead'),
                    icone: 'ok',
                    faz: async () => {
                      await api.lida(ws, c.id).catch(() => {})
                      reload()
                    },
                  },
                ]
              : []),
            {
              rotulo: archived.has(i.chave) ? t('shell.list.unarchive') : t('shell.list.archive'),
              icone: 'arquivo',
              faz: () => toggleConversation('arquivadas', i.chave),
            },
            ...(a ? [{ rotulo: t('shell.list.profile'), icone: 'bot', faz: () => ir(`/a/${a.id}`) }] : []),
            ...(c?.tipo === 'channel' && panel.cargo !== 'member'
              ? [
                  {
                    rotulo: t('shell.list.rename'),
                    icone: 'lapis',
                    faz: () => setRename({ id: c.id, nome: c.nome }),
                  },
                  {
                    rotulo: t('shell.list.deleteChannel'),
                    icone: 'lixo',
                    perigo: true,
                    faz: () => setDelete(c.id),
                  },
                ]
              : []),
          ]}
        />
        {rename && rename.id === c?.id && c && (
          <form
            className="form-canal"
            onSubmit={async (e) => {
              e.preventDefault()
              if (!rename?.nome.trim()) return
              await api.mudaConversa(ws, c.id, { nome: rename.nome.trim().replace(/^#/, '') })
              setRename(null)
              reload()
            }}
          >
            <input
              autoFocus
              value={rename.nome}
              onChange={(e) => setRename({ id: c.id, nome: e.target.value })}
              onKeyDown={(e) => e.key === 'Escape' && setRename(null)}
              onBlur={() => setRename(null)}
              aria-label={t('shell.list.newChannelName')}
            />
          </form>
        )}
        {remove === c?.id && c && (
          <div
            className="confirma-lista"
            role="alertdialog"
            aria-label={t('shell.list.deleteTheChannel')}
            onKeyDown={(e) => e.key === 'Escape' && setDelete(null)}
            ref={(el) => el?.querySelector<HTMLButtonElement>('button')?.focus()}
          >
            <p>
              {t('shell.list.deleteBefore')} <strong>#{c.nome}</strong> {t('shell.list.deleteAfter')}
            </p>
            <div className="linha">
              <button type="button" className="botao botao-fantasma botao-p" onClick={() => setDelete(null)}>
                {t('shell.pair.cancel')}
              </button>
              <button
                type="button"
                className="botao botao-perigo botao-p"
                onClick={async () => {
                  await api.apagaConversa(ws, c.id)
                  setDelete(null)
                  if (conversaAberta === c.id) ir('')
                  reload()
                }}
              >
                {t('shell.list.delete')}
              </button>
            </div>
          </div>
        )}
      </ItemWithPointer>
    )
  }

  const total = inbox ? inbox.itens.filter((x) => x.pendente).length : panel.aprovacoes.length
  const photo = account.pessoa.foto ?? null
  return (
    <aside className={`barra-lateral ${compacta ? 'compacta' : ''}`} aria-label={t('shell.list.chats')}>
      <div className="lat-topo">
        <WorkspaceSelector compacto={compacta} />
        <button
          type="button"
          className="lat-botao-mini so-largo"
          aria-label={compacta ? t('shell.top.showList') : t('shell.top.hideList')}
          title={compacta ? t('shell.top.showListKey') : t('shell.top.hideListKey')}
          onClick={alternaCompacta}
        >
          <Icon nome="lateral" tamanho={17} />
        </button>
      </div>
      <div className="lat-acoes">
        <button type="button" className="lat-busca" aria-label={t('shell.top.searchOrAsk')} onClick={buscar}>
          <Icon nome="busca" tamanho={15} />
          <span>{t('shell.top.searchOrAsk')}</span>
          <kbd>⌘K</kbd>
        </button>
        <Menu
          rotulo={t('shell.list.new')}
          icone="mais"
          classeBase="lat-novo"
          itens={[
            { rotulo: t('shell.list.newAgent'), icone: 'bot', atalho: '⇧⌘N', faz: novoAgente },
            { rotulo: t('shell.list.newChannel'), icone: 'hash', faz: () => setCreateChannel(true) },
          ]}
        />
      </div>
      <nav className="lat-paginas so-largo" aria-label={t('shell.rail.pages')}>
        {paginas.map((p) => (
          <button
            key={p.chave}
            type="button"
            className={`lat-pagina ${p.ativo ? 'sel' : ''}`}
            aria-current={p.ativo ? 'page' : undefined}
            aria-label={p.rotulo}
            title={compacta ? p.rotulo : undefined}
            onClick={() => ir(p.rota)}
          >
            <Icon nome={p.icone} tamanho={17} />
            <span>{p.rotulo}</span>
            {p.pede ? (
              <span className="lat-contador" title={plural('shell.rail.waitingCount', p.pede)}>
                <span key={p.pede}>{p.pede > 99 ? '99+' : p.pede}</span>
              </span>
            ) : p.vivo ? (
              <span className="lat-ponto trabalhando" />
            ) : null}
          </button>
        ))}
      </nav>
      <div className="lat-rolagem">
        {createChannel && (
          <form
            className="form-canal"
            onSubmit={async (e) => {
              e.preventDefault()
              if (!channelName.trim()) return
              const c = await api.criaCanal(ws, { nome: channelName })
              setChannelName('')
              setCreateChannel(false)
              ir(`/c/${c.id}`)
            }}
          >
            <input
              autoFocus
              value={channelName}
              onChange={(e) => setChannelName(e.target.value)}
              placeholder={t('shell.list.channelPlaceholder')}
              aria-label={t('shell.list.channelName')}
              onBlur={() => !channelName && setCreateChannel(false)}
            />
          </form>
        )}
        {groups.map((g) => {
          const closed = g.recolhe && recolhido.has(g.chave)
          const account = g.chave === 'precisa' ? total : g.itens.length
          return (
            <section key={g.chave} className="lat-grupo" aria-label={g.nome}>
              {g.recolhe ? (
                <button
                  type="button"
                  className="lat-grupo-topo recolhe"
                  aria-expanded={!closed}
                  onClick={() => toggleGroup(g.chave)}
                >
                  <Icon nome={closed ? 'direita' : 'baixo'} tamanho={12} />
                  <span>{g.nome}</span>
                  <span className="lat-grupo-qtd">{g.itens.length}</span>
                </button>
              ) : (
                <h2 className="lat-grupo-topo">
                  {g.marca && <span className={`lat-ponto ${g.marca}`} aria-hidden="true" />}
                  <span>{g.nome}</span>
                  {g.marca && <span className="lat-grupo-qtd">{account}</span>}
                </h2>
              )}
              {!closed && <ul>{g.itens.map((i) => line(i, g))}</ul>}
            </section>
          )
        })}
        {archived.size > 0 && (
          <button type="button" className="lat-arquivadas" onClick={() => setFile((v) => !v)}>
            {seeingFile ? t('shell.list.backToChats') : t('shell.list.archived')}
          </button>
        )}
      </div>
      <DiskCard ws={ws} />
      {FOOTER.map(({ chave, Rodape }) => (
        <Rodape key={chave} />
      ))}
      <div className="lat-rodape so-largo">
        <button
          type="button"
          className="lat-conta"
          aria-label={t('shell.rail.teamAndAccount', { name: panel.workspace.nome })}
          aria-expanded={menuAccount}
          onClick={() => setMenuAccount((v) => !v)}
        >
          {photo && !readProfile(photo) ? (
            <img className="avatar-pessoa foto" src={photo} alt="" width={28} height={28} />
          ) : (
            <ProfileIcon {...(readProfile(photo) ?? DEFAULT_PROFILE)} tamanho={28} />
          )}
          <span>{account.pessoa.nome}</span>
        </button>
        <button
          type="button"
          className="lat-botao-mini"
          aria-label={t('shell.rail.settings')}
          title={t('shell.rail.settingsTitle')}
          onClick={() => ir('/settings')}
        >
          <Icon nome="ajustes" tamanho={17} />
        </button>
        {menuAccount && <MenuAccount fecha={() => setMenuAccount(false)} ir={ir} atalhos={atalhos} />}
      </div>
    </aside>
  )
}
