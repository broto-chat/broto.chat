import { useState } from 'react'
import { api } from '../cliente/api'
import { rascunhos } from '../cliente/rascunhoNoAparelho'
import { casa, rotaPeloHash, vai } from '../cliente/rota'
import { fechaWorkspace, muda, useEstado } from '../cliente/store'
import { entregasNovas, naoVistos, pedeVoce } from '../comum/contagemDaCaixa'
import { useT } from '../comum/i18n'
import { ModeloAgente } from '../comum/Modelo'
import { FUNCOES } from '../funcoes/indice'
import { useMidia } from '../ganchos/dom'
import { useRotaPelaHash } from '../ganchos/endereco'
import { useEvento } from '../ganchos/evento'
import { useMandaParaOApp } from '../ganchos/ponte'
import { usePreferencia } from '../ganchos/preferencia'
import { useQuandoMuda } from '../ganchos/quandoMuda'
import { useAcentoDoWorkspace } from '../primitivas/acentoWorkspace'
import { Broto } from '../primitivas/Broto'
import { iniciais } from '../primitivas/base'
import { Icone } from '../primitivas/Icone'
import { IconePerfil, lePerfil, PERFIL_PADRAO } from '../primitivas/IconePerfil'
import { Atalhos } from './Atalhos'
import { Busca } from './Busca'
import { DiscoCheio } from './DiscoCheio'
import { FaixaSemHttps } from './FaixaSemHttps'
import { ListaLateral } from './Lista'
import { achaRota, paginaDe, rotasEmOrdem } from './rotas'

const ROTAS = rotasEmOrdem(FUNCOES)
const FAIXAS = FUNCOES.flatMap((f) => f.faixas ?? []).map((Faixa, i) => ({ chave: `faixa-${i}`, Faixa }))
const FUNDO = FUNCOES.flatMap((f) => f.fundo ?? []).map((Fundo, i) => ({ chave: `fundo-${i}`, Fundo }))
const NA_CASCA = FUNCOES.flatMap((f) => (f.useNaCasca ? [f.useNaCasca] : []))

const appDoComputador = () => (window as unknown as { brotoApp?: { marca(n: number): void } }).brotoApp

export function Casca({ caminho }: { caminho: string }) {
  const { t, plural } = useT()
  const painel = useEstado((e) => e.painel)
  const conta = useEstado((e) => e.conta)
  const execucoes = useEstado((e) => e.execucoes)
  const caixa = useEstado((e) => e.caixa)
  const aprovacoesPendentes = useEstado((e) => e.painel?.aprovacoes.length ?? 0)
  const pede = pedeVoce(caixa, aprovacoesPendentes)
  const caixaNova = naoVistos(caixa) > pede
  const bibliotecaNova = entregasNovas(caixa)
  const ws0 = painel?.workspace.id ?? ''
  useAcentoDoWorkspace(painel?.workspace.ajustes.cor)
  const [compacta, setCompacta] = usePreferencia('lista-compacta', false)
  const [largo] = useState(() => typeof matchMedia !== 'function' || matchMedia('(min-width: 64rem)').matches)
  const [painelAberto, setPainelAberto] = usePreferencia(
    largo ? 'painel-agente' : 'painel-agente-celular',
    largo,
  )
  const [abas, setAbas] = usePreferencia<string[]>(`abas:${ws0}`, [])
  useMandaParaOApp(pede, (n) => appDoComputador()?.marca(n))
  useEvento('janela', 'broto:ir', (e) => vai(`/w/${ws0}/${(e as CustomEvent<string>).detail}`), {
    ligado: Boolean(ws0),
  })
  useRotaPelaHash(ws0, Boolean(ws0 && rotaPeloHash), vai)
  const [atalhos, setAtalhos] = useState(false)
  const [busca, setBusca] = useState(false)
  const [listaCelular, setListaCelular] = useState(false)
  const [menuConta, setMenuConta] = useState(false)
  const [maisAberto, setMaisAberto] = useState(false)
  const media = useMidia('(min-width: 64rem) and (max-width: 1340px)')

  const base = `/w/${ws0}`
  const rota = caminho.slice(base.length) || '/'
  const conversaAberta = (casa('/c/:id', rota) ?? casa('/c/:id/t/:thread', rota))?.id ?? null

  useQuandoMuda([conversaAberta], () => {
    if (conversaAberta && !abas.includes(conversaAberta)) setAbas((a) => [...a, conversaAberta].slice(-8))
  })

  useEvento('janela', 'keydown', (e) => {
    const mod = e.metaKey || e.ctrlKey
    const k = e.key.toLowerCase()
    if (mod && k === 'k') {
      e.preventDefault()
      setBusca(true)
    } else if (mod && k === '/') {
      e.preventDefault()
      setAtalhos((v) => !v)
    } else if (mod && e.shiftKey && k === 'a') {
      e.preventDefault()
      if (ws0) vai(`/w/${ws0}/equipe`)
    } else if (mod && e.shiftKey && k === 'n') {
      e.preventDefault()
      if (ws0) vai(`/w/${ws0}/novo`)
    } else if (mod && k === 'b') {
      e.preventDefault()
      setCompacta((v) => !v)
    } else if (mod && k === '.') {
      e.preventDefault()
      setPainelAberto((v) => !v)
    }
  })

  for (const usa of NA_CASCA) usa()
  if (!painel || !conta?.pessoa) return null
  const ws = painel.workspace.id
  const ir = (c: string) => {
    setListaCelular(false)
    vai(base + c)
  }
  const novoAgente = (modelo?: string) => ir(modelo ? `/novo/${modelo}` : '/novo')

  const tela = (() => {
    const p = casa('/loja', rota) ?? casa('/loja/:aba', rota)
    if (p) {
      const destino =
        p.aba === 'habilidades' ? '/biblioteca/habilidades' : p.aba === 'apps' ? '/ajustes/apps' : '/novo'
      setTimeout(() => vai(base + destino, true))
      return null
    }
    const achada = achaRota(ROTAS, rota, casa)
    return achada ? achada.rota.tela(achada.p, { painelAberto, novoAgente: () => novoAgente() }) : null
  })()

  const pagina = paginaDe(FUNCOES, rota)
  const comLista = pagina !== 'ajustes' && pagina !== 'equipe'

  const pendentes = pede
  const rodando = Object.values(execucoes).some((x) => x.estado === 'rodando' || x.estado === 'na_fila')
  const hora = new Date().getHours()
  const estadoTime = pendentes
    ? 'esperando'
    : rodando
      ? 'trabalhando'
      : hora >= 23 || hora < 6
        ? 'dormindo'
        : 'parado'

  const pedeOk = new Set(painel.aprovacoes.map((x) => x.agenteId))
  const ocupados = painel.agentes
    .filter(
      (a) =>
        pedeOk.has(a.id) || a.estado === 'trabalhando' || a.estado === 'pensando' || a.estado === 'esperando',
    )
    .slice(0, 5)

  const conversaAtual = conversaAberta ? painel.conversas.find((c) => c.id === conversaAberta) : undefined
  const agenteAtual = conversaAtual?.agenteId
    ? painel.agentes.find((a) => a.id === conversaAtual.agenteId)
    : undefined

  const abreConversas = async () => {
    const ultima = abas.at(-1)
    if (ultima && painel.conversas.some((c) => c.id === ultima)) return ir(`/c/${ultima}`)
    const principal =
      painel.agentes.find((a) => a.id === painel.workspace.ajustes.principalId) ?? painel.agentes[0]
    if (!principal) return novoAgente()
    const c =
      painel.conversas.find((x) => x.tipo === 'direta' && x.agenteId === principal.id) ??
      (await api.conversaCom(ws, principal.id))
    ir(`/c/${c.id}`)
  }

  const fechaAba = (id: string) => {
    const resto = abas.filter((x) => x !== id)
    setAbas(resto)
    if (id === conversaAberta) {
      const outra = resto.at(-1)
      ir(outra ? `/c/${outra}` : '')
    }
  }

  return (
    <div
      className={`app pagina-${pagina} ${comLista ? 'com-lista' : ''} ${listaCelular ? 'lista-celular' : ''}`}
    >
      <header className="app-topo">
        <button
          type="button"
          className="topo-botao so-largo"
          aria-label={compacta ? t('shell.top.showList') : t('shell.top.hideList')}
          title={compacta ? t('shell.top.showListKey') : t('shell.top.hideListKey')}
          onClick={() => setCompacta((v) => !v)}
          disabled={!comLista}
        >
          <Icone nome="lateral" tamanho={17} />
        </button>
        <button
          type="button"
          className="topo-botao so-largo"
          aria-label={t('shell.top.back')}
          title={t('shell.top.back')}
          onClick={() => history.back()}
        >
          <Icone nome="esquerda" tamanho={16} />
        </button>
        <button
          type="button"
          className="topo-botao so-largo"
          aria-label={t('shell.top.forward')}
          title={t('shell.top.forward')}
          onClick={() => history.forward()}
        >
          <Icone nome="direita" tamanho={16} />
        </button>
        <nav className="abas-topo" aria-label={t('shell.top.tabs')}>
          {abas
            .map((id) => painel.conversas.find((c) => c.id === id))
            .filter((c) => c !== undefined)
            .map((c) => {
              const a = c.agenteId ? painel.agentes.find((x) => x.id === c.agenteId) : undefined
              const sel = c.id === conversaAberta
              return (
                <div key={c.id} className={`aba-topo ${sel ? 'sel' : ''}`}>
                  <button type="button" className="aba-topo-abre" onClick={() => ir(`/c/${c.id}`)}>
                    {a ? (
                      <Broto
                        cor={a.cor}
                        agenteId={a.id}
                        estado={a.estado}
                        expressao={a.expressao}
                        tamanho={18}
                      />
                    ) : (
                      <Icone nome="hash" tamanho={14} />
                    )}
                    <span className="aba-topo-nome">{a?.nome ?? c.nome}</span>
                    {(a?.funcao || (!a && c.descricao)) && (
                      <span className="aba-topo-sub">· {a ? a.funcao : c.descricao}</span>
                    )}
                    {(c.naoLidas ?? 0) > 0 && !sel && <span className="ponto-novo" />}
                  </button>
                  <button
                    type="button"
                    className="aba-topo-fecha"
                    aria-label={t('shell.top.closeTab', { name: a?.nome ?? c.nome })}
                    onClick={() => fechaAba(c.id)}
                  >
                    <Icone nome="x" tamanho={12} />
                  </button>
                </div>
              )
            })}
          <button
            type="button"
            className="topo-botao"
            aria-label={t('shell.top.openChat')}
            title={t('shell.top.openChatKey')}
            onClick={() => setBusca(true)}
          >
            <Icone nome="mais" tamanho={16} />
          </button>
        </nav>
        <span className="espaco" />
        {pagina !== 'conversa' && (
          <button type="button" className="busca-topo so-largo" onClick={() => setBusca(true)}>
            <Icone nome="busca" tamanho={14} />
            {t('shell.top.searchOrAsk')}
            <kbd>⌘K</kbd>
          </button>
        )}
        {agenteAtual && <ModeloAgente agente={agenteAtual} />}
        {pagina === 'conversa' && (
          <button
            type="button"
            className={`topo-botao ${painelAberto ? 'ativo' : ''}`}
            aria-label={painelAberto ? t('shell.top.closePanel') : t('shell.top.openPanel')}
            aria-pressed={painelAberto}
            title={painelAberto ? t('shell.top.closePanelKey') : t('shell.top.openPanelKey')}
            onClick={() => setPainelAberto((v) => !v)}
          >
            <Icone nome="painel" tamanho={17} />
          </button>
        )}
      </header>

      <nav className="app-trilho" aria-label={t('shell.rail.pages')}>
        <ItemTrilho
          icone="conversa"
          rotulo={t('shell.rail.chats')}
          ativo={pagina === 'conversa' || listaCelular}
          onClick={() => {
            if (!largoAgora()) {
              setMaisAberto(false)
              setListaCelular((v) => !v)
            } else abreConversas()
          }}
        />
        <ItemTrilho
          icone="inicio"
          rotulo={t('shell.rail.home')}
          titulo={t('shell.rail.homeTitle')}
          ativo={pagina === 'inicio' && !listaCelular}
          onClick={() => ir('')}
        />
        <ItemTrilho
          icone="caixa"
          rotulo={t('shell.rail.inbox')}
          titulo={t('shell.rail.inboxTitle')}
          ativo={pagina === 'caixa' && !listaCelular}
          contador={pede}
          vivo={caixaNova}
          onClick={() => ir('/caixa')}
        />
        <ItemTrilho
          icone="tarefas"
          rotulo={t('shell.rail.work')}
          titulo={t('shell.rail.workTitle')}
          ativo={pagina === 'trabalho' && !listaCelular}
          vivo={rodando}
          onClick={() => ir('/trabalho')}
        />
        <ItemTrilho
          icone="mic"
          rotulo={t('meetings.title')}
          titulo={t('shell.rail.meetingsTitle')}
          ativo={pagina === 'reunioes' && !listaCelular}
          onClick={() => ir('/reunioes')}
          so="largo"
        />
        <ItemTrilho
          icone="pessoas"
          rotulo={t('shell.rail.team')}
          titulo={t('shell.rail.teamTitle')}
          ativo={(pagina === 'agentes' || pagina === 'equipe') && !listaCelular}
          onClick={() => ir('/equipe')}
        />
        <ItemTrilho
          icone="biblioteca"
          rotulo={t('shell.rail.library')}
          titulo={t('shell.rail.libraryTitle')}
          ativo={pagina === 'biblioteca'}
          vivo={bibliotecaNova}
          onClick={() => ir('/biblioteca')}
          so="largo"
        />
        {ocupados.length > 0 && (
          <div className="trilho-agentes so-largo">
            {ocupados.map((a) => (
              <button
                key={a.id}
                type="button"
                className={`trilho-agente trilho-item-sem-fundo ${pedeOk.has(a.id) ? 'esperando' : ''}`}
                aria-label={`${a.nome}: ${pedeOk.has(a.id) ? t('shell.rail.waitingYou') : a.atividade || t('shell.rail.working')}`}
                data-dica={`${a.nome} · ${pedeOk.has(a.id) ? t('shell.rail.waitingYou') : a.atividade || t('shell.rail.working')}`}
                onClick={async () => {
                  const c =
                    painel.conversas.find((x) => x.tipo === 'direta' && x.agenteId === a.id) ??
                    (await api.conversaCom(ws, a.id))
                  ir(`/c/${c.id}`)
                }}
              >
                <Broto cor={a.cor} agenteId={a.id} estado={a.estado} expressao={a.expressao} tamanho={26} />
              </button>
            ))}
          </div>
        )}
        <span className="trilho-espaco" />
        <ItemTrilho
          icone="ajustes"
          rotulo={t('shell.rail.settings')}
          titulo={t('shell.rail.settingsTitle')}
          ativo={pagina === 'ajustes'}
          onClick={() => ir('/ajustes')}
          so="largo"
        />
        <div className="trilho-conta so-largo">
          <button
            type="button"
            className="trilho-time"
            aria-label={t('shell.rail.teamAndAccount', { name: painel.workspace.nome })}
            aria-expanded={menuConta}
            data-dica={painel.workspace.nome}
            onClick={() => setMenuConta((v) => !v)}
          >
            <MeuAvatar foto={conta?.pessoa?.foto ?? null} />
          </button>
          {estadoTime === 'esperando' && <span className="trilho-vivo trilho-conta-pede" />}
          {menuConta && (
            <MenuConta
              fecha={() => setMenuConta(false)}
              ir={ir}
              estado={estadoTime}
              resumo={
                pede
                  ? plural('shell.rail.waitingCount', pede)
                  : rodando
                    ? t('shell.rail.teamWorking')
                    : t('shell.rail.allCaughtUp')
              }
              atalhos={() => setAtalhos(true)}
            />
          )}
        </div>
        <button
          type="button"
          className={`trilho-item so-celular ${maisAberto ? 'ativo' : ''}`}
          aria-label={t('shell.rail.morePages')}
          aria-expanded={maisAberto}
          onClick={() => setMaisAberto((v) => !v)}
        >
          <Icone nome="pontos" tamanho={19} />
          <span className="trilho-rotulo">{t('shell.rail.more')}</span>
          {bibliotecaNova && <span className="trilho-vivo" />}
        </button>
      </nav>
      {maisAberto && (
        // biome-ignore lint/a11y/noStaticElementInteractions: tapping outside closes; Esc too
        <div
          className="fundo-transparente"
          onClick={() => setMaisAberto(false)}
          onKeyDown={(e) => e.key === 'Escape' && setMaisAberto(false)}
        >
          <nav className="menu-mais" aria-label={t('shell.rail.morePages')}>
            {(
              [
                ['mic', t('meetings.title'), '/reunioes'],
                ['biblioteca', t('shell.rail.library'), '/biblioteca'],
                ['ajustes', t('shell.rail.settings'), '/ajustes'],
                ['pessoas', t('shell.account.yours'), '/ajustes/conta'],
              ] as const
            ).map(([icone, rotulo, rota]) => (
              <button
                key={rota}
                type="button"
                onClick={() => {
                  setMaisAberto(false)
                  ir(rota)
                }}
              >
                {rota === '/ajustes/conta' ? (
                  <span className="avatar-pessoa pequeno">{iniciais(conta.pessoa?.nome ?? '')}</span>
                ) : (
                  <Icone nome={icone} tamanho={20} />
                )}
                {rotulo}
              </button>
            ))}
          </nav>
        </div>
      )}

      <div className="app-cartao">
        {comLista && (
          <ListaLateral
            compacta={compacta || (media && pagina === 'conversa' && painelAberto)}
            conversaAberta={conversaAberta}
            ir={ir}
            buscar={() => setBusca(true)}
            novoAgente={() => novoAgente()}
          />
        )}
        <main className="app-conteudo">
          <FaixaSemHttps />
          {FAIXAS.map(({ chave, Faixa }) => (
            <Faixa key={chave} rota={rota} />
          ))}
          {tela}
        </main>
      </div>

      {FUNDO.map(({ chave, Fundo }) => (
        <Fundo key={chave} />
      ))}
      <DiscoCheio />
      {busca && <Busca fecha={() => setBusca(false)} />}
      {atalhos && <Atalhos fecha={() => setAtalhos(false)} />}
    </div>
  )
}

const largoAgora = () => typeof matchMedia !== 'function' || matchMedia('(min-width: 64rem)').matches

function MeuAvatar({ foto }: { foto: string | null }) {
  if (foto && !lePerfil(foto))
    return <img className="avatar-pessoa foto" src={foto} alt="" width={40} height={40} />
  return <IconePerfil {...(lePerfil(foto) ?? PERFIL_PADRAO)} tamanho={40} />
}

function MenuConta({
  fecha,
  ir,
  estado,
  resumo,
  atalhos,
}: {
  fecha: () => void
  ir: (c: string) => void
  estado: 'esperando' | 'trabalhando' | 'dormindo' | 'parado'
  resumo: string
  atalhos: () => void
}) {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const conta = useEstado((e) => e.conta)
  if (!painel || !conta?.pessoa) return null
  const item = (icone: string, rotulo: string, f: () => void, classe = '') => (
    <button
      type="button"
      className={classe}
      onClick={() => {
        fecha()
        f()
      }}
    >
      <Icone nome={icone} tamanho={15} /> {rotulo}
    </button>
  )
  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: clicking outside closes; Esc too */}
      <div className="fundo-transparente" onClick={fecha} onKeyDown={(e) => e.key === 'Escape' && fecha()} />
      <div className="menu menu-conta">
        <p className="menu-cabeca">
          <strong>{painel.workspace.nome}</strong>
          <span>
            {conta.pessoa.nome} · {conta.pessoa.email}
          </span>
        </p>
        <p className="menu-estado">
          <Broto cor="ouro" estado={estado} tamanho={22} />
          {resumo}
        </p>
        <hr />
        {item('pessoas', t('shell.account.yours'), () => ir('/ajustes/conta'))}
        {item('ajuda', t('shell.account.help'), atalhos)}
        {item(
          'sair',
          t('shell.account.signOut'),
          async () => {
            await api.sair()
            rascunhos.apagaDaConta(conta.pessoa?.id ?? '')
            fechaWorkspace()
            muda(() => ({ conta: { pessoa: null } }))
            vai('/', true)
          },
          'perigo',
        )}
      </div>
    </>
  )
}

function ItemTrilho({
  icone,
  rotulo,
  ativo,
  contador,
  vivo,
  onClick,
  so,
  titulo,
}: {
  icone: string
  rotulo: string
  titulo?: string
  ativo: boolean
  contador?: number
  vivo?: boolean
  onClick: () => void
  so?: 'largo'
}) {
  return (
    <button
      type="button"
      className={`trilho-item ${ativo ? 'ativo' : ''} ${so === 'largo' ? 'so-largo' : ''}`}
      aria-label={titulo ?? rotulo}
      aria-current={ativo ? 'page' : undefined}
      data-dica={titulo ?? rotulo}
      onClick={onClick}
    >
      <Icone nome={icone} tamanho={19} />
      <span className="trilho-rotulo">{rotulo}</span>
      {contador ? <span className="contador">{contador > 99 ? '99+' : contador}</span> : null}
      {vivo && !contador ? <span className="trilho-vivo" /> : null}
    </button>
  )
}
