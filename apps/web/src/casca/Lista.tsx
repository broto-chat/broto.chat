import type { Agent, Conversation } from '@broto/tipos'
import { type CSSProperties, useMemo, useState } from 'react'
import { api, type MapaEquipe } from '../cliente/api'
import { useRascunhosDaLista } from '../cliente/rascunhoNoAparelho'
import { alternaConversa, recarrega, useEstado } from '../cliente/store'
import { emPausa, quandoVolta } from '../comum/emPausa'
import { idiomaAtual, t, useT } from '../comum/i18n'
import { FUNCOES } from '../funcoes/indice'
import { useCarrega } from '../ganchos/carga'
import { usePreferencia } from '../ganchos/preferencia'
import { Broto } from '../primitivas/Broto'
import { Icone } from '../primitivas/Icone'
import { Menu } from '../primitivas/Menu'
import { ItemComPonteiro } from '../primitivas/ponteiro'
import { CartaoDoDisco } from './CartaoDoDisco'
import { AGRUPAMENTOS, type Agrupamento, agrupa, podeAgruparPorSetor, setorDoCanal } from './listaAgrupa'
import { SeletorWorkspace } from './Workspaces'

function dataCurta(ms: number) {
  const d = new Date(ms)
  const loc = idiomaAtual()
  const hoje = new Date()
  const dias = Math.floor(
    (new Date(hoje.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 864e5,
  )
  if (dias <= 0) return d.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' })
  if (dias === 1) return t('shell.list.yesterday')
  if (dias < 7) return d.toLocaleDateString(loc, { weekday: 'short' }).replace('.', '')
  return d.toLocaleDateString(loc, { day: 'numeric', month: 'short' }).replace('.', '')
}

interface Item {
  chave: string
  agente?: Agent
  conversa?: Conversation
  em: number
}

const ocupadoAgente = (e?: string) => e === 'thinking' || e === 'working'

const RODAPE = FUNCOES.flatMap((f) => f.rodapeDaLista ?? []).map((Rodape, i) => ({
  chave: `rodape-${i}`,
  Rodape,
}))

export function ListaLateral({
  compacta,
  conversaAberta,
  ir,
  buscar,
  novoAgente,
}: {
  compacta: boolean
  conversaAberta: string | null
  ir: (c: string) => void
  buscar: () => void
  novoAgente: () => void
}) {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const conta = useEstado((e) => e.conta)
  const execucoes = useEstado((e) => e.execucoes)
  const prefs = useEstado((e) => e.prefs)
  const rascunhosDaLista = useRascunhosDaLista(conta?.pessoa?.id, painel?.workspace.id)
  const [filtro, setFiltro] = useState<'todas' | 'naoLidas' | 'arquivadas'>('todas')
  const [menuItem, setMenuItem] = useState<string | null>(null)
  const [renomeia, setRenomeia] = useState<{ id: string; nome: string } | null>(null)
  const [apagar, setApagar] = useState<string | null>(null)
  const [busca, setBusca] = useState('')
  const [criaCanal, setCriaCanal] = useState(false)
  const [nomeCanal, setNomeCanal] = useState('')
  const [escolhido, setAgrupamento] = usePreferencia<Agrupamento>('lista-agrupa', 'setor')
  const [recolhidos, setRecolhidos] = usePreferencia<string[]>('lista-recolhidos', [])
  const temSetores = painel ? podeAgruparPorSetor(painel.setores, painel.agentes) : false
  const agrupamento: Agrupamento = escolhido === 'setor' && !temSetores ? 'tipo' : escolhido
  const [mapa, setMapa] = useState<MapaEquipe | null>(null)
  const wsAtual = painel?.workspace.id
  useCarrega(
    (vivo) =>
      wsAtual && agrupamento === 'setor'
        ? api
            .mapa(wsAtual)
            .then((m) => vivo() && setMapa(m))
            .catch(() => {})
        : undefined,
    [wsAtual, agrupamento],
    { aviso: (a) => a.tipo === 'conversa' || a.tipo === 'setor' || a.tipo === 'agente' },
  )

  const dados = useMemo(() => {
    if (!painel) return null
    const pend = new Map<string, number>()
    for (const a of painel.aprovacoes) pend.set(a.agenteId, (pend.get(a.agenteId) ?? 0) + 1)
    const itens: Item[] = [
      ...painel.agentes.map((a) => {
        const c = painel.conversas.find((x) => x.tipo === 'direct' && x.agenteId === a.id)
        return { chave: a.id, agente: a, ...(c ? { conversa: c } : {}), em: c?.ultimaEm ?? a.criadoEm }
      }),
      ...painel.conversas
        .filter((c) => c.tipo === 'channel')
        .map((c) => ({ chave: c.id, conversa: c, em: c.ultimaEm ?? c.criadoEm })),
    ].sort((x, y) => y.em - x.em)
    return { pend, itens }
  }, [painel])
  if (!painel || !dados) return null
  const ws = painel.workspace.id
  const eu = conta?.pessoa?.id

  const termo = busca.trim().toLowerCase()
  const fixadas = new Set(prefs?.conversas.fixadas ?? [])
  const silenciadas = new Set(prefs?.conversas.silenciadas ?? [])
  const arquivadas = new Set(prefs?.conversas.arquivadas ?? [])
  const visiveis = dados.itens.filter((i) => {
    const arq = arquivadas.has(i.chave)
    if (filtro === 'arquivadas' ? !arq : arq) return false
    if (
      filtro === 'naoLidas' &&
      (!(i.conversa?.naoLidas ?? 0) || silenciadas.has(i.chave)) &&
      !dados.pend.has(i.agente?.id ?? '')
    )
      return false
    if (!termo) return true
    const nome = i.agente ? `${i.agente.nome} ${i.agente.funcao}` : (i.conversa?.nome ?? '')
    return nome.toLowerCase().includes(termo)
  })
  const precisam = visiveis
    .filter((i) => fixadas.has(i.chave))
    .sort((x, y) => [...fixadas].indexOf(x.chave) - [...fixadas].indexOf(y.chave))
  const resto = visiveis.filter((i) => !fixadas.has(i.chave))
  const canaisPorSetor = new Map(
    (mapa?.canais ?? []).map((c) => [c.id, setorDoCanal(c.agentes, painel.agentes)] as const),
  )
  const grupos = agrupa(resto, agrupamento, { setores: painel.setores, canais: canaisPorSetor })
  const recolhido = new Set(recolhidos)
  const alternaGrupo = (chave: string) =>
    setRecolhidos((r) => (r.includes(chave) ? r.filter((x) => x !== chave) : [...r, chave]))

  const abre = async (i: Item) => {
    if (i.conversa) return ir(`/c/${i.conversa.id}`)
    if (!i.agente) return
    const c = await api.conversaCom(ws, i.agente.id)
    ir(`/c/${c.id}`)
  }

  const linha = (i: Item) => {
    const a = i.agente
    const c = i.conversa
    const sel = Boolean(c && c.id === conversaAberta)
    const mudo = silenciadas.has(i.chave)
    const nao = c?.naoLidas ?? 0
    const pede = a ? dados.pend.get(a.id) : 0
    const trabalho = a
      ? Object.values(execucoes).find(
          (e) => e.agenteId === a.id && (e.estado === 'running' || e.estado === 'queued'),
        )
      : undefined
    const pausa = trabalho && emPausa(trabalho)
    const previa = pede
      ? a?.atividade || t('shell.list.needsOk')
      : trabalho && pausa
        ? t('shell.list.paused', {
            when: quandoVolta(trabalho, painel?.workspace.ajustes.fuso ?? 'America/Sao_Paulo'),
          })
        : trabalho
          ? trabalho.passos.at(-1)?.texto.replace(/`/g, '') || t('shell.list.working')
          : c?.previa
            ? `${c.previa.autorTipo === 'person' && c.previa.autorId === eu ? `${t('shell.list.you')} ` : ''}${c.previa.texto}`
            : a
              ? a.funcao || t('shell.list.startChat')
              : c?.descricao || t('shell.list.channel')
    const rascunho = !pede && c && !sel ? rascunhosDaLista.get(c.id) : undefined
    const nome = a?.nome ?? `#${c?.nome}`
    if (compacta)
      return (
        <ItemComPonteiro
          key={i.chave}
          agenteId={a?.id}
          expressao={a?.expressao}
          ocupado={ocupadoAgente(a?.estado)}
        >
          <button
            type="button"
            className={`lista-avatar ${sel ? 'sel' : ''}`}
            onClick={() => abre(i)}
            aria-label={nome}
            title={nome}
          >
            {a ? (
              <Broto cor={a.cor} estado={a.estado} expressao={a.expressao} agenteId={a.id} tamanho={52} />
            ) : (
              <span className="canal-icone grande">
                <Icone nome="hash" tamanho={18} />
              </span>
            )}
            {pede ? (
              <span className="selo-atencao">{pede}</span>
            ) : nao && !mudo ? (
              <span className="ponto-novo" />
            ) : null}
          </button>
        </ItemComPonteiro>
      )
    const aberto = menuItem === i.chave
    return (
      <ItemComPonteiro
        key={i.chave}
        agenteId={a?.id}
        expressao={a?.expressao}
        ocupado={ocupadoAgente(a?.estado)}
        className={`lista-li ${aberto ? 'com-menu' : ''}`}
      >
        <button
          type="button"
          className={`lista-item ${sel ? 'sel' : ''} ${nao && !mudo ? 'nao-lida' : ''}`}
          onClick={() => abre(i)}
          onContextMenu={(e) => {
            e.preventDefault()
            setMenuItem(i.chave)
          }}
        >
          <span className="lista-item-avatar">
            {a ? (
              <Broto cor={a.cor} estado={a.estado} expressao={a.expressao} agenteId={a.id} tamanho={52} />
            ) : (
              <span className="canal-icone grande">
                <Icone nome="hash" tamanho={18} />
              </span>
            )}
            {pede ? (
              <span className="selo-atencao" title={t('shell.list.needsYou')}>
                <Icone nome="cadeado" tamanho={10} />
              </span>
            ) : null}
          </span>
          <span className="lista-item-textos">
            <span className="lista-item-linha">
              <span className="lista-item-nome">{nome}</span>
              {a?.funcao && <span className="lista-item-papel">{a.funcao}</span>}
              {painel.workspace.ajustes.principalId === a?.id && (
                <span className="estrela-principal" title={t('shell.list.mainAgent')}>
                  <Icone nome="estrela" tamanho={11} />
                </span>
              )}
              {a?.pausado && <span className="lista-item-pausado">{t('shell.list.pausedBadge')}</span>}
              {fixadas.has(i.chave) && <Icone nome="fixar" tamanho={11} className="lista-item-marca" />}
              {mudo && <Icone nome="mudo" tamanho={12} className="lista-item-marca" />}
              <span className="espaco" />
              {c?.ultimaEm ? <span className="lista-item-data">{dataCurta(c.ultimaEm)}</span> : null}
            </span>
            <span className="lista-item-linha">
              {rascunho ? (
                <span className="lista-item-previa">
                  <span className="lista-item-rascunho">{t('shell.list.draft')}</span> {rascunho}
                </span>
              ) : (
                <span className={`lista-item-previa ${pede ? 'atencao' : trabalho && !pausa ? 'vivo' : ''}`}>
                  {previa}
                </span>
              )}
              {nao > 0 && <span className={`nao-lidas ${mudo ? 'mudo' : ''}`}>{nao}</span>}
            </span>
          </span>
        </button>
        <Menu
          rotulo={t('shell.list.options', { name: nome })}
          classeBase="lista-item-mais"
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
                    icone: 'ok',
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
            ...(a ? [{ rotulo: t('shell.list.profile'), icone: 'bot', faz: () => ir(`/a/${a.id}`) }] : []),
            ...(c?.tipo === 'channel' && painel.cargo !== 'member'
              ? [
                  {
                    rotulo: t('shell.list.rename'),
                    icone: 'lapis',
                    faz: () => setRenomeia({ id: c.id, nome: c.nome }),
                  },
                  {
                    rotulo: t('shell.list.deleteChannel'),
                    icone: 'lixo',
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

  return (
    <aside className={`lista-lateral ${compacta ? 'compacta' : ''}`} aria-label={t('shell.list.chats')}>
      <SeletorWorkspace compacto={compacta} />
      {compacta ? (
        <button
          type="button"
          className="topo-botao centro"
          aria-label={t('shell.list.search')}
          onClick={buscar}
        >
          <Icone nome="busca" tamanho={16} />
        </button>
      ) : (
        <>
          <div className="lista-busca">
            <label className="campo-busca">
              <Icone nome="busca" tamanho={15} />
              <input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder={t('shell.list.search')}
                aria-label={t('shell.list.searchChats')}
              />
            </label>
            <Menu
              rotulo={t('shell.list.new')}
              icone="mais"
              classeBase="botao-redondo"
              itens={[
                { rotulo: t('shell.list.newAgent'), icone: 'bot', atalho: '⇧⌘N', faz: novoAgente },
                { rotulo: t('shell.list.newChannel'), icone: 'hash', faz: () => setCriaCanal(true) },
              ]}
            />
          </div>
          <div className="lista-filtros" role="tablist" aria-label={t('shell.list.filter')}>
            {(
              [
                ['todas', t('shell.list.all')],
                ['naoLidas', t('shell.list.unread')],
                ...(arquivadas.size ? ([['arquivadas', t('shell.list.archived')]] as const) : []),
              ] as const
            ).map(([k, rotulo]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={filtro === k}
                className={filtro === k ? 'sel' : ''}
                onClick={() => setFiltro(k)}
              >
                {rotulo}
              </button>
            ))}
          </div>
          <div className="lista-agrupa">
            <span>{t('shell.list.groupBy')}</span>
            <div className="lista-agrupa-opcoes">
              {AGRUPAMENTOS.filter(([k]) => k !== 'setor' || temSetores).map(([k, chave]) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={agrupamento === k}
                  className={agrupamento === k ? 'sel' : ''}
                  onClick={() => setAgrupamento(k)}
                >
                  {t(chave)}
                </button>
              ))}
            </div>
          </div>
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
        </>
      )}
      <div className="lista-rolagem">
        {precisam.length > 0 && (
          <>
            <ul>{precisam.map(linha)}</ul>
            {resto.length > 0 && <hr className="lista-divisa" />}
          </>
        )}
        {grupos.map((g, n) => {
          if (!g.nome || compacta)
            return (
              <div key={g.chave}>
                {compacta && n > 0 && <hr className="lista-divisa" />}
                <ul>{g.itens.map(linha)}</ul>
              </div>
            )
          const fechado = recolhido.has(`${agrupamento}:${g.chave}`)
          const novas = g.itens.reduce(
            (soma, i) => soma + (silenciadas.has(i.chave) ? 0 : (i.conversa?.naoLidas ?? 0)),
            0,
          )
          const pedem = g.itens.some((i) => i.agente && dados.pend.has(i.agente.id))
          return (
            <section key={g.chave} className="lista-grupo" aria-label={g.nome}>
              <button
                type="button"
                className="lista-grupo-topo"
                aria-expanded={!fechado}
                onClick={() => alternaGrupo(`${agrupamento}:${g.chave}`)}
              >
                <Icone
                  nome="direita"
                  tamanho={12}
                  className={`lista-grupo-seta ${fechado ? '' : 'aberta'}`}
                />
                {g.cor && (
                  <span
                    className="lista-grupo-cor"
                    style={{ '--cor-setor': `var(--agente-${g.cor})` } as CSSProperties}
                  />
                )}
                <span className="lista-grupo-nome">{g.nome}</span>
                {fechado && pedem && (
                  <span className="selo-atencao lista-grupo-pede" title={t('shell.list.needsYou')}>
                    <Icone nome="cadeado" tamanho={10} />
                  </span>
                )}
                {fechado && novas > 0 && <span className="nao-lidas">{novas}</span>}
                <span className="lista-grupo-qtd">{g.itens.length}</span>
              </button>
              {!fechado && <ul className="lista-grupo-itens">{g.itens.map(linha)}</ul>}
            </section>
          )
        })}
        {visiveis.length === 0 && !compacta && (
          <p className="discreto pequeno lista-nada">
            {filtro === 'naoLidas'
              ? t('shell.list.nothingUnread')
              : filtro === 'arquivadas'
                ? t('shell.list.nothingArchived')
                : t('shell.list.noMatch')}
          </p>
        )}
      </div>
      {!compacta && <CartaoDoDisco ws={ws} />}
      {!compacta && RODAPE.map(({ chave, Rodape }) => <Rodape key={chave} />)}
    </aside>
  )
}
