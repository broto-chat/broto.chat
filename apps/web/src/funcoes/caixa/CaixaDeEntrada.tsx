import type { InboxItem } from '@broto/types'
import { useMemo, useState } from 'react'
import { api, decisionError } from '../../cliente/api'
import { go } from '../../cliente/route'
import { reload, useEstado } from '../../cliente/store'
import { type Key, useT } from '../../comum/i18n'
import { IN_INBOX } from '../../comum/inboxCount'
import { InboxAction } from '../../comum/OtherPlaceQuestions'
import { useMidia } from '../../ganchos/dom'
import { useEvento } from '../../ganchos/evento'
import { Broto } from '../../primitivas/Broto'
import { iniciais } from '../../primitivas/base'
import { Icone } from '../../primitivas/Icone'
import { Aprovar } from './Caixa'
import { CaixaCarregando } from './CaixaCarregando'
import { agrupaFalhas, type ItemAgrupado } from './caixaAgrupa'
import { aprovacaoDe, digitando, entraEmLote, frase, useCaixa } from './itens'
import { Petalas } from './Petalas'
import { Previa } from './Previa'
import { shownItem } from './shownItem'
import { curto, ha } from './tempo'

const FILTROS_CAIXA: [string, Key, (i: InboxItem) => boolean, boolean][] = [
  ['tudo', 'inbox.filter.all', () => true, true],
  ['voce', 'inbox.filter.waiting', (i) => i.pendente, true],
  ['mencoes', 'inbox.filter.mentions', (i) => i.tipo === 'mencao', true],
  ['diretas', 'inbox.filter.directs', (i) => i.tipo === 'direta', false],
  ['threads', 'inbox.filter.threads', (i) => i.tipo === 'thread', false],
  [
    'problemas',
    'inbox.filter.problems',
    (i) => i.tipo === 'falha' || i.tipo === 'servidor' || i.tipo === 'verificacao',
    true,
  ],
]

const DIA = 86_400_000

export function grupoDoDia(em: number, agora = Date.now()): 'hoje' | 'ontem' | 'semana' | 'antes' {
  const hoje = new Date(agora)
  hoje.setHours(0, 0, 0, 0)
  const ini = hoje.getTime()
  if (em >= ini) return 'hoje'
  if (em >= ini - DIA) return 'ontem'
  if (em >= ini - 6 * DIA) return 'semana'
  return 'antes'
}

const GRUPOS = [
  ['inbox.group.today', ['hoje']],
  ['inbox.group.week', ['ontem', 'semana']],
  ['inbox.group.before', ['antes']],
] as const

const ehProblema = (i: InboxItem) => i.tipo === 'falha' || i.tipo === 'servidor'

export function CaixaDeEntrada() {
  const { t, plural } = useT()
  const { ws, caixa, aprovacoes, vista, arquiva, abre } = useCaixa()
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const [filtro, setFiltro] = useState('tudo')
  const [sel, setSel] = useState<string | null>(null)
  const [selecionando, setSelecionando] = useState(false)
  const [marcadas, setMarcadas] = useState<string[]>([])
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const largo = useMidia('(min-width: 64rem)')

  const itens = useMemo(() => {
    const f = FILTROS_CAIXA.find(([k]) => k === filtro)?.[2] ?? (() => true)
    return agrupaFalhas((caixa?.itens ?? []).filter(IN_INBOX).filter(f))
  }, [caixa, filtro])

  const pede = itens.filter((i) => i.pendente)
  const resto = itens.filter((i) => !i.pendente)
  const grupos = GRUPOS.map(([nome, dias]) => ({
    nome,
    itens: resto.filter((i) => (dias as readonly string[]).includes(grupoDoDia(i.em))),
  })).filter((x) => x.itens.length)
  const ordem = [...pede, ...grupos.flatMap((x) => x.itens)]
  const aberto = largo ? shownItem(ordem, sel) : null
  if (aberto && aberto.chave !== sel) setSel(aberto.chave)

  const escolhidos = ordem.filter((i) => marcadas.includes(i.chave))
  const aprovaveis = escolhidos.filter((i) => i.pendente)
  const arquivaveis = escolhidos.filter((i) => !i.pendente)
  const limpa = () => {
    setMarcadas([])
    setSelecionando(false)
    setErro('')
  }
  const marca = (i: ItemAgrupado) => {
    if (!entraEmLote(i, aprovacaoDe(i, aprovacoes))) return
    setSelecionando(true)
    setMarcadas((m) => (m.includes(i.chave) ? m.filter((x) => x !== i.chave) : [...m, i.chave]))
  }
  const decide = async (d: 'approved' | 'declined') => {
    setOcupado(true)
    setErro('')
    try {
      for (const i of aprovaveis) {
        const ap = aprovacaoDe(i, aprovacoes)
        if (ap) await api.decide(ws, ap.id, d, false, { metodo: 'tap' }, ap.versao)
      }
      limpa()
    } catch (e) {
      setErro(decisionError(e, () => reload().catch(() => {})))
    } finally {
      setOcupado(false)
    }
  }
  const arquivaUm = (i: ItemAgrupado) => {
    const n = ordem.indexOf(i)
    setSel(ordem[n + 1]?.chave ?? ordem[n - 1]?.chave ?? null)
    arquiva(i.chaves)
  }

  useEvento('janela', 'keydown', (e) => {
    if (digitando(e)) return
    const i = ordem.findIndex((x) => x.chave === aberto?.chave)
    const atual = ordem[i]
    if (['j', 'k', 'ArrowDown', 'ArrowUp'].includes(e.key))
      (document.activeElement as HTMLElement | null)?.blur()
    if (e.key === 'j' || e.key === 'ArrowDown') {
      e.preventDefault()
      setSel(ordem[Math.min(ordem.length - 1, i + 1)]?.chave ?? null)
    } else if (e.key === 'k' || e.key === 'ArrowUp') {
      e.preventDefault()
      setSel(ordem[Math.max(0, i - 1)]?.chave ?? null)
    } else if (e.key === 'Enter' && atual && !(e.target as HTMLElement | null)?.closest?.('button, a'))
      abre(atual)
    else if (e.key === 'e' && atual && !atual.pendente) arquivaUm(atual)
    else if (e.key === 'x' && atual) marca(atual)
    else if (e.key === 'Escape') limpa()
  })

  if (!caixa) return <CaixaCarregando />

  const todos = caixa.itens.filter(IN_INBOX)
  const esperando = todos.filter((i) => i.pendente).length
  const agenteDe = (i: InboxItem) => agentes.find((a) => a.id === i.agenteId)

  const avatar = (i: InboxItem, tamanho: number) => {
    const ag = agenteDe(i)
    return ag ? (
      <Broto cor={ag.cor} estado={ag.estado} expressao={ag.expressao} agenteId={ag.id} tamanho={tamanho} />
    ) : (
      <span className="avatar-pessoa">{iniciais(i.autor)}</span>
    )
  }

  const linha = (i: ItemAgrupado) => {
    const ap = aprovacaoDe(i, aprovacoes)
    const novo = !i.pendente && i.em > vista
    const pode = entraEmLote(i, ap)
    const sub = i.pendente
      ? [
          `${i.autor} ${frase(i, ap)}`,
          selecionando && ap ? t(`inbox.risk.${ap.risco}`) : '',
          selecionando && !pode ? t('inbox.select.notInBatch') : '',
        ]
          .filter(Boolean)
          .join(' · ')
      : i.texto
    return (
      <li
        key={i.chave}
        className={`cxa-linha ${aberto?.chave === i.chave ? 'sel' : ''} ${i.pendente ? 'pede' : ''} ${novo ? 'novo' : ''}`}
      >
        {selecionando && (
          <button
            type="button"
            className="cxa-marca"
            aria-pressed={marcadas.includes(i.chave)}
            aria-label={t('inbox.select.choose', { titulo: i.titulo })}
            disabled={!pode}
            onClick={() => marca(i)}
          >
            <span aria-hidden="true">{marcadas.includes(i.chave) && <Icone nome="ok" tamanho={11} />}</span>
          </button>
        )}
        <button
          type="button"
          className="cxa-abre"
          aria-current={aberto?.chave === i.chave ? 'true' : undefined}
          onClick={() => (largo ? setSel(i.chave) : abre(i))}
        >
          <span className="cxa-avatar">{avatar(i, 40)}</span>
          <span className="cxa-textos">
            <span className="cxa-titulo">
              {ehProblema(i) && (
                <span className="cxa-perigo">
                  <Icone nome="aviso" tamanho={14} />
                </span>
              )}
              <span>
                {i.titulo}
                {i.vezes > 1 ? ` ×${i.vezes}` : ''}
              </span>
            </span>
            {sub && <span className="cxa-sub">{sub}</span>}
          </span>
          <span className="cxa-quando">
            {curto(i.em)}
            {novo && <span className="cxa-ponto" role="img" aria-label={t('inbox.unread.label')} />}
          </span>
        </button>
      </li>
    )
  }

  const cartao = (i: ItemAgrupado) => {
    const ap = aprovacaoDe(i, aprovacoes)
    return (
      <li key={i.chave} className={`cxa-pedido ${ap ? 'aprovar' : ''}`}>
        <div className="cxa-pedido-quem">
          {avatar(i, 24)}
          <strong>{i.autor}</strong>
          <span>{frase(i, ap)}</span>
          <time>{ha(i.em)}</time>
        </div>
        <button type="button" className="cxa-pedido-texto" onClick={() => abre(i)}>
          <span className="cxa-pedido-titulo">{i.titulo}</span>
          {ap && ap.ferramenta !== 'perguntar' && <span className="cxa-pedido-sub">{i.texto}</span>}
        </button>
        {i.acao && <InboxAction acao={i.acao} />}
        {ap && ap.ferramenta !== 'perguntar' && ap.ferramenta !== 'pedir_ajuda_na_tela' ? (
          <Aprovar id={ap.id} sempre />
        ) : i.acao ? null : (
          <button type="button" className="cxa-botao neutro" onClick={() => abre(i)}>
            {i.tipo === 'proposta'
              ? t('inbox.seeProposal')
              : i.tipo === 'pergunta' || i.tipo === 'enquete' || ap
                ? t('inbox.reply')
                : t('inbox.review')}
          </button>
        )}
      </li>
    )
  }

  const novidade = (i: ItemAgrupado) => (
    <li key={i.chave} className="cxa-novidade">
      <button type="button" onClick={() => abre(i)}>
        {avatar(i, 40)}
        <span className="cxa-textos">
          <span className="cxa-novidade-topo">
            <span className="cxa-titulo">
              <span>{i.titulo}</span>
            </span>
            <time>{ha(i.em)}</time>
          </span>
          <span className="cxa-sub">
            {ehProblema(i) && (
              <span className="cxa-perigo">
                <Icone nome="aviso" tamanho={14} />
              </span>
            )}
            <span>{i.texto}</span>
          </span>
        </span>
      </button>
    </li>
  )

  const arquivaResto = resto.length > 0 && (
    <button
      type="button"
      className="cxa-botao fantasma cxa-arquiva-resto"
      onClick={() => arquiva(resto.flatMap((i) => i.chaves))}
    >
      <Icone nome="arquivar" tamanho={16} />
      {t('inbox.archiveRest')}
    </button>
  )

  return (
    <div className="cxa">
      <header className="cxa-topo">
        <h1>{t('inbox.title')}</h1>
        <nav className="cxa-filtros" aria-label={t('inbox.filter.label')}>
          {FILTROS_CAIXA.map(([k, rotulo, f, sempre]) => {
            const n = todos.filter(f).length
            if (!sempre && !n && filtro !== k) return null
            return (
              <button
                key={k}
                type="button"
                className={filtro === k ? 'sel' : ''}
                aria-pressed={filtro === k}
                onClick={() => {
                  setFiltro(k)
                  setSel(null)
                }}
              >
                {t(rotulo)}
                {k !== 'tudo' && <span className={k === 'voce' && n ? 'pede' : ''}>{n}</span>}
              </button>
            )
          })}
        </nav>
        {esperando > 0 && <p className="cxa-esperam">{plural('inbox.waitingCount', esperando)}</p>}
        <span className="cxa-estica" />
        {!selecionando && ordem.length > 0 && (
          <button
            type="button"
            className="cxa-botao texto cxa-escolher"
            onClick={() => setSelecionando(true)}
          >
            {t('inbox.select.start')}
          </button>
        )}
        {arquivaResto}
      </header>
      {itens.length === 0 ? (
        <div className="cxa-vazio">
          <Petalas />
          <div>
            <Broto cor="ouro" estado="idle" tamanho={132} seguir interativo />
            <h2>{t('inbox.allCaughtUp')}</h2>
            <p>{filtro === 'tudo' ? t('inbox.empty.all') : t('inbox.empty.filtered')}</p>
            <button
              type="button"
              className="cxa-botao neutro"
              onClick={() => go(`/w/${ws}/trabalho/operacao`)}
            >
              {t('inbox.empty.see')}
            </button>
          </div>
        </div>
      ) : largo ? (
        <div className="cxa-paineis">
          <div className="cxa-lista">
            {selecionando && (
              <div className="cxa-lote" role="toolbar" aria-label={t('inbox.select.toolbar')}>
                <span>{plural('inbox.select.count', escolhidos.length)}</span>
                <button type="button" className="cxa-botao fantasma" onClick={limpa}>
                  {t('inbox.select.clear')}
                </button>
                {arquivaveis.length > 0 && (
                  <button
                    type="button"
                    className="cxa-botao fantasma"
                    onClick={() => {
                      arquiva(arquivaveis.flatMap((i) => i.chaves))
                      limpa()
                    }}
                  >
                    {t('inbox.archive')}
                  </button>
                )}
                {aprovaveis.length > 0 && (
                  <>
                    <button
                      type="button"
                      className="cxa-botao fantasma"
                      disabled={ocupado}
                      onClick={() => decide('declined')}
                    >
                      {t('inbox.decline')}
                    </button>
                    <button
                      type="button"
                      className="cxa-botao principal"
                      disabled={ocupado}
                      onClick={() => decide('approved')}
                    >
                      {t('inbox.select.approve', { n: aprovaveis.length })}
                    </button>
                  </>
                )}
              </div>
            )}
            {erro && (
              <p className="erro-texto pequeno" role="alert">
                {erro}
              </p>
            )}
            {pede.length > 0 && (
              <section aria-label={t('inbox.filter.waiting')}>
                <p className="cxa-grupo pede">{t('inbox.group.waiting', { n: pede.length })}</p>
                <ul>{pede.map(linha)}</ul>
              </section>
            )}
            {grupos.map((g) => (
              <section key={g.nome} aria-label={t(g.nome)}>
                <p className="cxa-grupo">{t(g.nome)}</p>
                <ul>{g.itens.map(linha)}</ul>
              </section>
            ))}
          </div>
          {aberto && (
            <Previa
              item={aberto}
              selecionando={selecionando}
              abre={() => abre(aberto)}
              arquiva={() => arquivaUm(aberto)}
            />
          )}
        </div>
      ) : (
        <div className="cxa-celular">
          {pede.length > 0 && (
            <section aria-label={t('inbox.filter.waiting')}>
              <p className="cxa-grupo">{t('inbox.phone.waiting')}</p>
              <ul className="cxa-pedidos">{pede.map(cartao)}</ul>
            </section>
          )}
          {resto.length > 0 && (
            <section aria-label={t('inbox.phone.news')}>
              <p className="cxa-grupo">{t('inbox.phone.news')}</p>
              <ul>{resto.map(novidade)}</ul>
              {arquivaResto}
            </section>
          )}
        </div>
      )}
    </div>
  )
}
