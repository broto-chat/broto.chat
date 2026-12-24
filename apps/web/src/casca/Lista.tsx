import type { Agent, Conversation } from '@broto/types'
import { useMemo, useState } from 'react'
import { api } from '../cliente/api'
import { useRascunhosDaLista } from '../cliente/rascunhoNoAparelho'
import { alternaConversa, recarrega, useEstado } from '../cliente/store'
import { emPausa, quandoVolta } from '../comum/emPausa'
import { type Chave, useT } from '../comum/i18n'
import { FUNCOES } from '../funcoes/indice'
import { usePreferencia } from '../ganchos/preferencia'
import { Broto } from '../primitivas/Broto'
import { Icone, type NomeIcone } from '../primitivas/Icone'
import { IconePerfil, lePerfil, PERFIL_PADRAO } from '../primitivas/IconePerfil'
import { Menu } from '../primitivas/Menu'
import { ItemComPonteiro } from '../primitivas/ponteiro'
import { CartaoDoDisco } from './CartaoDoDisco'
import { agrupaLateral, type Grupo, type Pedido, pedidosPorAgente } from './listaAgrupa'
import { MenuConta } from './MenuConta'
import { SeletorWorkspace } from './Workspaces'

interface Item {
  chave: string
  agente?: Agent
  conversa?: Conversation
  em: number
}

const ocupadoAgente = (e?: string) => e === 'thinking' || e === 'working'

const FRASE_DO_PEDIDO: Record<Pedido, Chave> = {
  aprovacao: 'shell.list.needsOk',
  pergunta: 'shell.list.askedQuestion',
  proposta: 'shell.list.hasProposal',
  revisao: 'shell.list.waitingReview',
  falha: 'shell.list.somethingFailed',
}

export interface ItemDoMenuPrincipal {
  chave: string
  icone: NomeIcone
  rotulo: string
  rota: string
  ativo: boolean
  pede?: number
  vivo?: boolean
}

const RODAPE = FUNCOES.flatMap((f) => f.rodapeDaLista ?? []).map((Rodape, i) => ({
  chave: `rodape-${i}`,
  Rodape,
}))

export function ListaLateral({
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
  paginas: ItemDoMenuPrincipal[]
  ir: (c: string) => void
  buscar: () => void
  novoAgente: () => void
  alternaCompacta: () => void
  atalhos: () => void
}) {
  const { t, plural } = useT()
  const painel = useEstado((e) => e.painel)
  const conta = useEstado((e) => e.conta)
  const execucoes = useEstado((e) => e.execucoes)
  const caixa = useEstado((e) => e.caixa)
  const prefs = useEstado((e) => e.prefs)
  const rascunhosDaLista = useRascunhosDaLista(conta?.pessoa?.id, painel?.workspace.id)
  const [arquivo, setArquivo] = useState(false)
  const [menuConta, setMenuConta] = useState(false)
  const [menuItem, setMenuItem] = useState<string | null>(null)
  const [renomeia, setRenomeia] = useState<{ id: string; nome: string } | null>(null)
  const [apagar, setApagar] = useState<string | null>(null)
  const [criaCanal, setCriaCanal] = useState(false)
  const [nomeCanal, setNomeCanal] = useState('')
  const [recolhidos, setRecolhidos] = usePreferencia<string[]>('lista-recolhidos', [])

  const itens = useMemo(() => {
    if (!painel) return null
    return [
      ...painel.agentes.map((a) => {
        const c = painel.conversas.find((x) => x.tipo === 'direct' && x.agenteId === a.id)
        return {
          chave: a.id,
          agente: a,
          ...(c ? { conversa: c } : {}),
          em: c?.ultimaEm ?? a.criadoEm,
        } as Item
      }),
      ...painel.conversas
        .filter((c) => c.tipo === 'channel')
        .map((c) => ({ chave: c.id, conversa: c, em: c.ultimaEm ?? c.criadoEm }) as Item),
    ].sort((x, y) => y.em - x.em)
  }, [painel])
  if (!painel || !itens || !conta?.pessoa) return null
  const ws = painel.workspace.id
  const eu = conta.pessoa.id

  const fixadas = new Set(prefs?.conversas.fixadas ?? [])
  const silenciadas = new Set(prefs?.conversas.silenciadas ?? [])
  const arquivadas = new Set(prefs?.conversas.arquivadas ?? [])
  const vendoArquivo = arquivo && arquivadas.size > 0
  const visiveis = itens.filter((i) => arquivadas.has(i.chave) === vendoArquivo)
  const pedidos = pedidosPorAgente(caixa?.itens, painel.aprovacoes)
  const trabalhoDe = (a: Agent) =>
    Object.values(execucoes).find(
      (e) => e.agenteId === a.id && (e.estado === 'running' || e.estado === 'queued'),
    )
  const ocupados = new Set(
    painel.agentes.filter((a) => trabalhoDe(a) || ocupadoAgente(a.estado)).map((a) => a.id),
  )
  const grupos = agrupaLateral(visiveis, {
    setores: painel.setores,
    pedidos,
    ocupados,
    fixadas: [...fixadas],
  })
  const recolhido = new Set(recolhidos)
  const alternaGrupo = (chave: string) =>
    setRecolhidos((r) => (r.includes(chave) ? r.filter((x) => x !== chave) : [...r, chave]))

  const abre = async (i: Item) => {
    if (i.conversa) return ir(`/c/${i.conversa.id}`)
    if (!i.agente) return
    const c = await api.conversaCom(ws, i.agente.id)
    ir(`/c/${c.id}`)
  }

  const linha = (i: Item, g: Grupo<Item>) => {
    const a = i.agente
    const c = i.conversa
    const sel = Boolean(c && c.id === conversaAberta)
    const mudo = silenciadas.has(i.chave)
    const nao = mudo ? 0 : (c?.naoLidas ?? 0)
    const pedido = a ? pedidos.get(a.id) : undefined
    const trabalho = a ? trabalhoDe(a) : undefined
    const pausa = trabalho && emPausa(trabalho)
    const rascunho = !pedido && c && !sel ? rascunhosDaLista.get(c.id) : undefined
    const nome = a?.nome ?? c?.nome ?? ''
    const dorme = a?.estado === 'sleeping' || a?.pausado
    const legenda = pedido
      ? t(FRASE_DO_PEDIDO[pedido])
      : trabalho && pausa
        ? t('shell.list.paused', { when: quandoVolta(trabalho, painel.workspace.ajustes.fuso) })
        : trabalho
          ? trabalho.passos.at(-1)?.texto.replace(/`/g, '') || t('shell.list.working')
          : a?.pausado
            ? t('shell.list.pausedBadge')
            : (a?.funcao ?? '')
    const resumo = c?.previa
      ? `${c.previa.autorTipo === 'person' && c.previa.autorId === eu ? `${t('shell.list.you')} ` : ''}${c.previa.texto}`
      : (c?.descricao ?? '')
    const aberto = menuItem === i.chave
    return (
      <ItemComPonteiro
        key={i.chave}
        agenteId={a?.id}
        expressao={a?.expressao}
        ocupado={ocupadoAgente(a?.estado)}
        className={`lat-li ${aberto ? 'com-menu' : ''}`}
      >
        <button
          type="button"
          className={`lat-item ${a ? 'agente' : 'canal'} ${sel ? 'sel' : ''} ${pedido ? 'pede' : ''} ${nao ? 'nao-lida' : ''} ${dorme ? 'dorme' : ''}`}
          aria-label={a ? (compacta ? nome : undefined) : `#${nome}`}
          title={compacta ? nome : resumo || undefined}
          onClick={() => abre(i)}
          onContextMenu={(e) => {
            e.preventDefault()
            setMenuItem(i.chave)
          }}
        >
          {a ? (
            <span className="lat-avatar">
              <Broto cor={a.cor} estado={a.estado} expressao={a.expressao} agenteId={a.id} tamanho={26} />
            </span>
          ) : (
            <span className="lat-hash" aria-hidden="true">
              #
            </span>
          )}
          <span className="lat-textos">
            <span className="lat-nome">
              <span>{nome}</span>
              {mudo && <Icone nome="mudo" tamanho={11} />}
            </span>
            {a && (
              <span className="lat-legenda">
                {rascunho ? `${t('shell.list.draft')} ${rascunho}` : legenda}
              </span>
            )}
          </span>
          {pedido ? (
            <span className="lat-ponto precisa" title={t('shell.list.needsYou')} />
          ) : nao > 0 ? (
            <span className="lat-novas">{nao}</span>
          ) : g.marca === 'trabalhando' ? (
            <span className="lat-ponto trabalhando" />
          ) : null}
        </button>
        <Menu
          rotulo={t('shell.list.options', { name: nome })}
          classeBase="lat-mais"
          aberto={aberto}
          aoMudar={(v) => setMenuItem(v ? i.chave : null)}
          itens={[
            {
              rotulo: fixadas.has(i.chave) ? t('shell.list.unpin') : t('shell.list.pin'),
              icone: 'fixar',
              faz: () => alternaConversa('fixadas', i.chave),
            },
            {
              rotulo: mudo ? t('shell.list.unmute') : t('shell.list.mute'),
              icone: 'mudo',
              faz: () => alternaConversa('silenciadas', i.chave),
            },
            ...(c && nao > 0
              ? [
                  {
                    rotulo: t('shell.list.markRead'),
                    icone: 'ok' as const,
                    faz: async () => {
                      await api.lida(ws, c.id).catch(() => {})
                      recarrega()
                    },
                  },
                ]
              : []),
            {
              rotulo: arquivadas.has(i.chave) ? t('shell.list.unarchive') : t('shell.list.archive'),
              icone: 'arquivo',
              faz: () => alternaConversa('arquivadas', i.chave),
            },
            ...(a
              ? [{ rotulo: t('shell.list.profile'), icone: 'bot' as const, faz: () => ir(`/a/${a.id}`) }]
              : []),
            ...(c?.tipo === 'channel' && painel.cargo !== 'member'
              ? [
                  {
                    rotulo: t('shell.list.rename'),
                    icone: 'lapis' as const,
                    faz: () => setRenomeia({ id: c.id, nome: c.nome }),
                  },
                  {
                    rotulo: t('shell.list.deleteChannel'),
                    icone: 'lixo' as const,
                    perigo: true,
                    faz: () => setApagar(c.id),
                  },
                ]
              : []),
          ]}
        />
        {renomeia && renomeia.id === c?.id && c && (
          <form
            className="form-canal"
            onSubmit={async (e) => {
              e.preventDefault()
              if (!renomeia?.nome.trim()) return
              await api.mudaConversa(ws, c.id, { nome: renomeia.nome.trim().replace(/^#/, '') })
              setRenomeia(null)
              recarrega()
            }}
          >
            <input
              autoFocus
              value={renomeia.nome}
              onChange={(e) => setRenomeia({ id: c.id, nome: e.target.value })}
              onKeyDown={(e) => e.key === 'Escape' && setRenomeia(null)}
              onBlur={() => setRenomeia(null)}
              aria-label={t('shell.list.newChannelName')}
            />
          </form>
        )}
        {apagar === c?.id && c && (
          <div
            className="confirma-lista"
            role="alertdialog"
            aria-label={t('shell.list.deleteTheChannel')}
            onKeyDown={(e) => e.key === 'Escape' && setApagar(null)}
            ref={(el) => el?.querySelector<HTMLButtonElement>('button')?.focus()}
          >
            <p>
              {t('shell.list.deleteBefore')} <strong>#{c.nome}</strong> {t('shell.list.deleteAfter')}
            </p>
            <div className="linha">
              <button type="button" className="botao botao-fantasma botao-p" onClick={() => setApagar(null)}>
                {t('shell.pair.cancel')}
              </button>
              <button
                type="button"
                className="botao botao-perigo botao-p"
                onClick={async () => {
                  await api.apagaConversa(ws, c.id)
                  setApagar(null)
                  if (conversaAberta === c.id) ir('')
                  recarrega()
                }}
              >
                {t('shell.list.delete')}
              </button>
            </div>
          </div>
        )}
      </ItemComPonteiro>
    )
  }

  const total = caixa ? caixa.itens.filter((x) => x.pendente).length : painel.aprovacoes.length
  const foto = conta.pessoa.foto ?? null
  return (
    <aside className={`barra-lateral ${compacta ? 'compacta' : ''}`} aria-label={t('shell.list.chats')}>
      <div className="lat-topo">
        <SeletorWorkspace compacto={compacta} />
        <button
          type="button"
          className="lat-botao-mini so-largo"
          aria-label={compacta ? t('shell.top.showList') : t('shell.top.hideList')}
          title={compacta ? t('shell.top.showListKey') : t('shell.top.hideListKey')}
          onClick={alternaCompacta}
        >
          <Icone nome="lateral" tamanho={17} />
        </button>
      </div>
      <div className="lat-acoes">
        <button type="button" className="lat-busca" aria-label={t('shell.top.searchOrAsk')} onClick={buscar}>
          <Icone nome="busca" tamanho={15} />
          <span>{t('shell.top.searchOrAsk')}</span>
          <kbd>⌘K</kbd>
        </button>
        <Menu
          rotulo={t('shell.list.new')}
          icone="mais"
          classeBase="lat-novo"
          itens={[
            { rotulo: t('shell.list.newAgent'), icone: 'bot', atalho: '⇧⌘N', faz: novoAgente },
            { rotulo: t('shell.list.newChannel'), icone: 'hash', faz: () => setCriaCanal(true) },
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
            <Icone nome={p.icone} tamanho={17} />
            <span>{p.rotulo}</span>
            {p.pede ? (
              <span className="lat-contador" title={plural('shell.rail.waitingCount', p.pede)}>
                {p.pede > 99 ? '99+' : p.pede}
              </span>
            ) : p.vivo ? (
              <span className="lat-ponto trabalhando" />
            ) : null}
          </button>
        ))}
      </nav>
      <div className="lat-rolagem">
        {criaCanal && (
          <form
            className="form-canal"
            onSubmit={async (e) => {
              e.preventDefault()
              if (!nomeCanal.trim()) return
              const c = await api.criaCanal(ws, { nome: nomeCanal })
              setNomeCanal('')
              setCriaCanal(false)
              ir(`/c/${c.id}`)
            }}
          >
            <input
              autoFocus
              value={nomeCanal}
              onChange={(e) => setNomeCanal(e.target.value)}
              placeholder={t('shell.list.channelPlaceholder')}
              aria-label={t('shell.list.channelName')}
              onBlur={() => !nomeCanal && setCriaCanal(false)}
            />
          </form>
        )}
        {grupos.map((g) => {
          const fechado = g.recolhe && recolhido.has(g.chave)
          const conta = g.chave === 'precisa' ? total : g.itens.length
          return (
            <section key={g.chave} className="lat-grupo" aria-label={g.nome}>
              {g.recolhe ? (
                <button
                  type="button"
                  className="lat-grupo-topo recolhe"
                  aria-expanded={!fechado}
                  onClick={() => alternaGrupo(g.chave)}
                >
                  <Icone nome={fechado ? 'direita' : 'baixo'} tamanho={12} />
                  <span>{g.nome}</span>
                  <span className="lat-grupo-qtd">{g.itens.length}</span>
                </button>
              ) : (
                <h2 className="lat-grupo-topo">
                  {g.marca && <span className={`lat-ponto ${g.marca}`} aria-hidden="true" />}
                  <span>{g.nome}</span>
                  {g.marca && <span className="lat-grupo-qtd">{conta}</span>}
                </h2>
              )}
              {!fechado && <ul>{g.itens.map((i) => linha(i, g))}</ul>}
            </section>
          )
        })}
        {arquivadas.size > 0 && (
          <button type="button" className="lat-arquivadas" onClick={() => setArquivo((v) => !v)}>
            {vendoArquivo ? t('shell.list.backToChats') : t('shell.list.archived')}
          </button>
        )}
      </div>
      <CartaoDoDisco ws={ws} />
      {RODAPE.map(({ chave, Rodape }) => (
        <Rodape key={chave} />
      ))}
      <div className="lat-rodape so-largo">
        <button
          type="button"
          className="lat-conta"
          aria-label={t('shell.rail.teamAndAccount', { name: painel.workspace.nome })}
          aria-expanded={menuConta}
          onClick={() => setMenuConta((v) => !v)}
        >
          {foto && !lePerfil(foto) ? (
            <img className="avatar-pessoa foto" src={foto} alt="" width={28} height={28} />
          ) : (
            <IconePerfil {...(lePerfil(foto) ?? PERFIL_PADRAO)} tamanho={28} />
          )}
          <span>{conta.pessoa.nome}</span>
        </button>
        <button
          type="button"
          className="lat-botao-mini"
          aria-label={t('shell.rail.settings')}
          title={t('shell.rail.settingsTitle')}
          onClick={() => ir('/ajustes')}
        >
          <Icone nome="ajustes" tamanho={17} />
        </button>
        {menuConta && <MenuConta fecha={() => setMenuConta(false)} ir={ir} atalhos={atalhos} />}
      </div>
    </aside>
  )
}
