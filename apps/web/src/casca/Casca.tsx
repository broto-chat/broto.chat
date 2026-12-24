import { useState } from 'react'
import { casa, rotaPeloHash, vai } from '../cliente/rota'
import { useEstado } from '../cliente/store'
import { entregasNovas, naoVistos, pedeVoce } from '../comum/contagemDaCaixa'
import { useT } from '../comum/i18n'
import { FUNCOES } from '../funcoes/indice'
import { useRotaPelaHash } from '../ganchos/endereco'
import { useEvento } from '../ganchos/evento'
import { useMandaParaOApp } from '../ganchos/ponte'
import { usePreferencia } from '../ganchos/preferencia'
import { useAcentoDoWorkspace } from '../primitivas/acentoWorkspace'
import { iniciais } from '../primitivas/base'
import { Icone, type NomeIcone } from '../primitivas/Icone'
import { Atalhos } from './Atalhos'
import { Busca } from './Busca'
import { DiscoCheio } from './DiscoCheio'
import { FaixaSemConexao } from './FaixaSemConexao'
import { FaixaSemHttps } from './FaixaSemHttps'
import { type ItemDoMenuPrincipal, ListaLateral } from './Lista'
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
  const [painelAberto, setPainelAberto] = usePreferencia('painel-detalhes', false)
  useMandaParaOApp(pede, (n) => appDoComputador()?.marca(n))
  useEvento('janela', 'broto:ir', (e) => vai(`/w/${ws0}/${(e as CustomEvent<string>).detail}`), {
    ligado: Boolean(ws0),
  })
  useEvento('janela', 'broto:atalhos', () => setAtalhos(true))
  useRotaPelaHash(ws0, Boolean(ws0 && rotaPeloHash), vai)
  const [atalhos, setAtalhos] = useState(false)
  const [busca, setBusca] = useState(false)
  const [listaCelular, setListaCelular] = useState(false)
  const [menuConta, setMenuConta] = useState(false)
  const [maisAberto, setMaisAberto] = useState(false)

  const base = `/w/${ws0}`
  const rota = caminho.slice(base.length) || '/'
  const conversaAberta = (casa('/c/:id', rota) ?? casa('/c/:id/t/:thread', rota))?.id ?? null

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
    return achada
      ? achada.rota.tela(achada.p, {
          painelAberto,
          alternaPainel: () => setPainelAberto((v) => !v),
          novoAgente: () => novoAgente(),
        })
      : null
  })()

  const pagina = paginaDe(FUNCOES, rota)
  const rodando = Object.values(execucoes).some((x) => x.estado === 'running' || x.estado === 'queued')
  const itensDoMenu: Omit<ItemDoMenuPrincipal, 'ativo'>[] = [
    { chave: 'inicio', icone: 'inicio', rotulo: t('shell.rail.home'), rota: '' },
    { chave: 'caixa', icone: 'caixa', rotulo: t('shell.rail.inbox'), rota: '/caixa', pede, vivo: caixaNova },
    { chave: 'trabalho', icone: 'tarefas', rotulo: t('shell.rail.work'), rota: '/trabalho' },
    { chave: 'reunioes', icone: 'mic', rotulo: t('meetings.title'), rota: '/reunioes' },
    { chave: 'equipe', icone: 'pessoas', rotulo: t('shell.rail.team'), rota: '/equipe' },
    {
      chave: 'biblioteca',
      icone: 'biblioteca',
      rotulo: t('shell.rail.library'),
      rota: '/biblioteca',
      vivo: bibliotecaNova,
    },
  ]
  const paginas = itensDoMenu.map((p) => ({
    ...p,
    ativo: (p.chave === pagina || (p.chave === 'equipe' && pagina === 'agentes')) && !listaCelular,
  }))

  return (
    <div
      className={`app pagina-${pagina} ${compacta ? 'compacta' : ''} ${listaCelular ? 'lista-celular' : ''}`}
    >
      <nav className="app-trilho so-celular" aria-label={t('shell.rail.pages')}>
        <ItemTrilho
          icone="conversa"
          rotulo={t('shell.rail.chats')}
          ativo={pagina === 'conversa' || listaCelular}
          onClick={() => {
            setMaisAberto(false)
            setListaCelular((v) => !v)
          }}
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
        <button
          type="button"
          className={`trilho-item ${maisAberto ? 'ativo' : ''}`}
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
                ['inicio', t('shell.rail.home'), ''],
                ['pessoas', t('shell.rail.team'), '/equipe'],
                ['mic', t('meetings.title'), '/reunioes'],
                ['biblioteca', t('shell.rail.library'), '/biblioteca'],
                ['ajustes', t('shell.rail.settings'), '/ajustes'],
                ['pessoas', t('shell.account.yours'), '/ajustes/conta'],
              ] as const
            ).map(([icone, rotulo, rota]) => (
              <button
                key={icone + rota}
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

      <ListaLateral
        compacta={compacta}
        conversaAberta={conversaAberta}
        paginas={paginas}
        ir={ir}
        buscar={() => setBusca(true)}
        novoAgente={() => novoAgente()}
        alternaCompacta={() => setCompacta((v) => !v)}
        atalhos={() => setAtalhos(true)}
      />

      <div className="app-cartao">
        <main className="app-conteudo">
          <FaixaSemConexao />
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
  icone: NomeIcone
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
