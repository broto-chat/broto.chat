import type { Execucao, ItemCaixa } from '@broto/tipos'
import { useMemo, useRef, useState } from 'react'
import { api, erroDaDecisao } from '../../cliente/api'
import { vai } from '../../cliente/rota'
import { muda, recarrega, useEstado, usePode } from '../../cliente/store'
import { BotaoDitar } from '../../comum/BotaoDitar'
import { CartaoAprovacao, FormSegredo } from '../../comum/Cartoes'
import { DA_CAIXA } from '../../comum/contagemDaCaixa'
import { type Chave, idiomaAtual, useT } from '../../comum/i18n'
import { AcaoNaCaixa } from '../../comum/PerguntasDeOutroLugar'
import { useEvento } from '../../ganchos/evento'
import { useQuandoMuda } from '../../ganchos/quandoMuda'
import { useDepois } from '../../ganchos/tempo'
import { BotaoAprovar, type ComoAprovou } from '../../primitivas/BotaoAprovar'
import { Broto } from '../../primitivas/Broto'
import { Botao, duracao, iniciais, quando, Vazio } from '../../primitivas/base'
import { Escolha } from '../../primitivas/Escolha'
import { Icone } from '../../primitivas/Icone'
import { opcoesAgentes } from '../../primitivas/opcoes'
import { Texto } from '../../primitivas/Texto'
import { AGORA_A_VISTA, agoraAVista } from './agora'
import { agrupaFalhas, type ItemAgrupado, levaAContas } from './caixaAgrupa'
import { DetalheDoErro } from './DetalheDoErro'

const FILTROS: [string, Chave, (i: ItemCaixa) => boolean][] = [
  ['tudo', 'inbox.filter.all', () => true],
  ['voce', 'inbox.filter.asks', (i) => i.pendente],
  ['mencoes', 'inbox.filter.mentions', (i) => i.tipo === 'mencao'],
  [
    'problemas',
    'inbox.filter.problems',
    (i) => i.tipo === 'falha' || i.tipo === 'servidor' || i.tipo === 'verificacao',
  ],
]

export const ICONE: Record<ItemCaixa['tipo'], string> = {
  aprovacao: 'cadeado',
  proposta: 'regras',
  pergunta: 'conversa',
  enquete: 'grafico',
  direta: 'envelope',
  thread: 'pilha',
  revisao: 'trabalho',
  mencao: 'conversa',
  falha: 'aviso',
  entrega: 'arquivo',
  wiki: 'biblioteca',
  servidor: 'aviso',
  verificacao: 'regras',
}

export function Inicio() {
  const { t, plural } = useT()
  const ws = useEstado((e) => e.ws) as string
  const caixa = useEstado((e) => e.caixa)
  const conta = useEstado((e) => e.conta)
  const execucoes = useEstado((e) => e.execucoes)
  const podeContas = usePode('chaves.ia')
  const fuso = useEstado((e) => e.painel?.workspace.ajustes.fuso)
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const aprovacoes = useEstado((e) => e.painel?.aprovacoes) ?? []
  const [filtro, setFiltro] = useState('tudo')
  const [sel, setSel] = useState<string | null>(null)
  const largo = typeof matchMedia === 'function' && matchMedia('(min-width: 64rem)').matches
  const vistaAoAbrir = useRef<number | null>(null)
  if (caixa && vistaAoAbrir.current === null) vistaAoAbrir.current = caixa.vistaEm

  const carregada = caixa !== null
  useDepois(
    () =>
      api
        .caixaVista(ws)
        .then((c) => muda(() => ({ caixa: c })))
        .catch(() => {}),
    carregada ? 1500 : null,
    [ws],
  )

  const itens = useMemo(() => {
    const f = FILTROS.find(([k]) => k === filtro)?.[2] ?? (() => true)
    return agrupaFalhas((caixa?.itens ?? []).filter(DA_CAIXA).filter(f), { podeContas, fuso })
  }, [caixa, filtro, podeContas, fuso])

  if (!caixa) return <div className="pagina carregando" />

  const vista = vistaAoAbrir.current ?? 0
  const pede = itens.filter((i) => i.pendente)
  const novos = itens.filter((i) => !i.pendente && i.em > vista)
  const antes = itens.filter((i) => !i.pendente && i.em <= vista)
  const arquiva = async (chaves: string[]) => {
    if (!chaves.length) return
    muda((e) =>
      e.caixa ? { caixa: { ...e.caixa, itens: e.caixa.itens.filter((i) => !chaves.includes(i.chave)) } } : {},
    )
    const c = await api.caixaArquiva(ws, chaves).catch(() => null)
    if (c) muda(() => ({ caixa: c }))
  }
  const abre = (i: ItemCaixa | ItemAgrupado) => {
    if (levaAContas(i)) return vai(`/w/${ws}/ajustes/ia`)
    const a = i.alvo
    if (a.tela === 'conversa') vai(`/w/${ws}/c/${a.conversaId}${a.threadId ? `/t/${a.threadId}` : ''}`)
    else if (a.tela === 'aprovar') {
      const ap = aprovacoes.find((x) => x.id === a.aprovacaoId)
      vai(`/w/${ws}${ap?.conversaId ? `/c/${ap.conversaId}` : ''}`)
    } else if (a.tela === 'tarefa') vai(`/w/${ws}/trabalho`)
    else if (a.tela === 'entrega') vai(`/w/${ws}/biblioteca/arquivos`)
    else if (a.tela === 'servidor') vai(`/w/${ws}/ajustes/servidor`)
    else if (a.tela === 'operacao') vai(`/w/${ws}/trabalho/operacao`)
    else vai(`/w/${ws}/biblioteca/wiki/${a.paginaId}`)
  }

  const ordem = [...pede, ...novos, ...antes]
  const ativas = Object.values(execucoes).filter((e) => e.estado === 'running' || e.estado === 'queued')
  const primeiro = conta?.pessoa?.nome.split(' ')[0]
  const h = new Date().getHours()
  const saudacao =
    h < 12
      ? t('inbox.greeting.morning')
      : h < 18
        ? t('inbox.greeting.afternoon')
        : t('inbox.greeting.evening')
  const resumo = [
    pede.length ? plural('inbox.home.summary.waiting', pede.length) : '',
    ativas.length ? t('inbox.home.summary.working', { n: ativas.length }) : '',
  ]
    .filter(Boolean)
    .join(' · ')
  const aberto = ordem.find((i) => i.chave === sel) ?? null
  const escolhe = (i: ItemAgrupado) => (largo ? setSel(i.chave) : abre(i))

  const linha = (i: ItemAgrupado) => {
    const ag = agentes.find((a) => a.id === i.agenteId)
    const novo = !i.pendente && i.em > vista
    return (
      <li
        key={i.chave}
        className={`caixa-item caixa-${i.tipo} ${novo ? 'novo' : ''} ${sel === i.chave ? 'sel' : ''}`}
      >
        <span className="caixa-quem">
          {ag ? (
            <Broto cor={ag.cor} estado={ag.estado} expressao={ag.expressao} agenteId={ag.id} tamanho={40} />
          ) : (
            <span className="avatar-pessoa">{iniciais(i.autor)}</span>
          )}
          <span className="caixa-tipo">
            <Icone nome={ICONE[i.tipo]} tamanho={11} />
          </span>
        </span>
        <div className="caixa-miolo">
          <button type="button" className="caixa-textos" onClick={() => escolhe(i)}>
            <span className="caixa-titulo">
              {i.titulo}
              {i.vezes > 1 && <span className="discreto"> ×{i.vezes}</span>}
            </span>
            <span className="caixa-texto">{i.texto}</span>
          </button>
          {i.detalhe && <DetalheDoErro texto={i.detalhe} />}
          {i.acao && <AcaoNaCaixa acao={i.acao} />}
        </div>
        <span className="discreto pequeno caixa-quando">{quando(i.em)}</span>
        <span className="caixa-lado">
          {i.alvo.tela === 'aprovar' ? (
            <Aprovar id={i.alvo.aprovacaoId} />
          ) : levaAContas(i) ? (
            <Botao pequeno tipo="secundario" onClick={() => abre(i)}>
              {i.conta?.rotulo}
            </Botao>
          ) : i.acao ? null : i.pendente ? (
            <Botao pequeno tipo="secundario" onClick={() => abre(i)}>
              {t('inbox.review')}
            </Botao>
          ) : (
            <button
              type="button"
              className="botao-icone caixa-arquivar"
              aria-label={t('inbox.archive')}
              title={t('inbox.archive')}
              onClick={() => arquiva(i.chaves)}
            >
              <Icone nome="ok" tamanho={15} />
            </button>
          )}
        </span>
      </li>
    )
  }

  return (
    <div className={`pagina caixa ${aberto ? 'com-previa' : ''}`}>
      <TeclasCaixa
        ordem={ordem}
        sel={sel}
        setSel={setSel}
        abre={abre}
        arquiva={(i) => !i.pendente && arquiva(i.chaves)}
      />
      <header className="pagina-topo">
        <div>
          <h1>
            {saudacao}
            {primeiro ? `, ${primeiro}` : ''}
          </h1>
          <p className="discreto">{resumo || t('inbox.allCaughtUp')}</p>
        </div>
        {antes.length + novos.length > 0 && (
          <Botao
            pequeno
            tipo="fantasma"
            icone="ok"
            onClick={() => arquiva([...novos, ...antes].flatMap((i) => i.chaves))}
          >
            {t('inbox.home.archiveAll')}
          </Botao>
        )}
      </header>
      <AvisoDoLimite />
      <PedidoRapido />
      {ativas.length > 0 && <TrabalhandoAgora ativas={ativas} />}
      <div className="filtros margem-baixo">
        {FILTROS.map(([k, rotuloFiltro, f]) => {
          const n = caixa.itens.filter(DA_CAIXA).filter(f).length
          return (
            <button
              key={k}
              type="button"
              className={`pilula ${filtro === k ? 'sel' : ''}`}
              aria-pressed={filtro === k}
              onClick={() => setFiltro(k)}
            >
              {t(rotuloFiltro)}
              {n > 0 && <span className="discreto"> {n}</span>}
            </button>
          )
        })}
      </div>
      {itens.length === 0 ? (
        <Vazio
          titulo={t('inbox.allCaughtUp')}
          texto={filtro === 'tudo' ? t('inbox.home.empty') : t('inbox.empty.filtered')}
          estado="parado"
        />
      ) : (
        <div className="caixa-corpo">
          <div className="caixa-colunas">
            {pede.length > 0 && (
              <>
                <p className="secao-titulo papel-texto-atencao">{t('inbox.home.asks', { n: pede.length })}</p>
                <ul className="caixa-lista">{pede.map(linha)}</ul>
              </>
            )}
            {novos.length > 0 && (
              <>
                <p className="secao-titulo">{t('inbox.home.new', { n: novos.length })}</p>
                <ul className="caixa-lista">{novos.map(linha)}</ul>
              </>
            )}
            {antes.length > 0 && (
              <>
                <p className="secao-titulo">{t('inbox.home.before')}</p>
                <ul className="caixa-lista">{antes.map(linha)}</ul>
              </>
            )}
          </div>
          {aberto && (
            <PreviaCaixa
              item={aberto}
              fecha={() => setSel(null)}
              abre={() => abre(aberto)}
              arquiva={() => {
                const i = ordem.indexOf(aberto)
                setSel(ordem[i + 1]?.chave ?? ordem[i - 1]?.chave ?? null)
                arquiva(aberto.chaves)
              }}
            />
          )}
        </div>
      )}
    </div>
  )
}

export function TeclasCaixa({
  ordem,
  sel,
  setSel,
  abre,
  arquiva,
}: {
  ordem: ItemAgrupado[]
  sel: string | null
  setSel: (c: string | null) => void
  abre: (i: ItemAgrupado) => void
  arquiva: (i: ItemAgrupado) => void
}) {
  useEvento('janela', 'keydown', (e) => {
    const alvo = e.target as HTMLElement | null
    if (alvo && /^(INPUT|TEXTAREA|SELECT)$/.test(alvo.tagName)) return
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const i = ordem.findIndex((x) => x.chave === sel)
    const atual = ordem[i]
    if (['j', 'k', 'ArrowDown', 'ArrowUp'].includes(e.key))
      (document.activeElement as HTMLElement | null)?.blur()
    if (e.key === 'j' || e.key === 'ArrowDown') {
      e.preventDefault()
      setSel(ordem[Math.min(ordem.length - 1, i + 1)]?.chave ?? null)
    } else if (e.key === 'k' || e.key === 'ArrowUp') {
      e.preventDefault()
      setSel(ordem[Math.max(0, i - 1)]?.chave ?? null)
    } else if (e.key === 'Enter' && atual) abre(atual)
    else if (e.key === 'e' && atual) arquiva(atual)
    else if (e.key === 'Escape') setSel(null)
  })
  return null
}

export function PreviaCaixa({
  item,
  fecha,
  abre,
  arquiva,
}: {
  item: ItemCaixa
  fecha: () => void
  abre: () => void
  arquiva: () => void
}) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const podeContas = usePode('chaves.ia')
  const fuso = useEstado((e) => e.painel?.workspace.ajustes.fuso)
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const aprovacoes = useEstado((e) => e.painel?.aprovacoes) ?? []
  const [resposta, setResposta] = useState('')
  const campoResposta = useRef<HTMLTextAreaElement>(null)
  const [enviado, setEnviado] = useState(false)
  useQuandoMuda([item.chave], () => {
    setResposta('')
    setEnviado(false)
  })
  const ag = agentes.find((a) => a.id === item.agenteId)
  const a = item.alvo
  const ap = a.tela === 'aprovar' ? aprovacoes.find((x) => x.id === a.aprovacaoId) : undefined
  const responde = async () => {
    if (a.tela !== 'conversa' || !resposta.trim()) return
    await api.envia(ws, a.conversaId, resposta.trim(), a.threadId ?? null).catch(() => {})
    setResposta('')
    setEnviado(true)
  }
  const rotuloAbrir =
    a.tela === 'conversa' || a.tela === 'aprovar'
      ? t('inbox.preview.openConversation')
      : a.tela === 'tarefa'
        ? t('inbox.preview.openTask')
        : a.tela === 'entrega'
          ? t('inbox.preview.openFile')
          : t('inbox.preview.openPage')
  return (
    <aside className="caixa-previa" aria-label={t('inbox.preview.label')}>
      <header className="caixa-previa-topo">
        {ag ? (
          <Broto cor={ag.cor} estado={ag.estado} expressao={ag.expressao} agenteId={ag.id} tamanho={52} />
        ) : (
          <span className="avatar-pessoa">{iniciais(item.autor)}</span>
        )}
        <span className="item-textos">
          <strong>{item.autor}</strong>
          <span className="discreto pequeno">{quando(item.em)}</span>
        </span>
        <span className="espaco" />
        <button
          type="button"
          className="botao-icone"
          aria-label={t('inbox.preview.close')}
          title={t('inbox.preview.close')}
          onClick={fecha}
        >
          <Icone nome="x" tamanho={15} />
        </button>
      </header>
      <h2 className="caixa-previa-titulo">{item.titulo}</h2>
      <div className="caixa-previa-texto">
        <Texto texto={item.texto} />
      </div>
      {ap && ap.estado === 'pending' && <CartaoAprovacao aprovacao={ap} />}
      {a.tela === 'entrega' && (
        <a
          className="botao botao-secundario"
          href={api.urlEntrega(ws, a.entregaId)}
          target="_blank"
          rel="noreferrer"
        >
          <Icone nome="arquivo" tamanho={15} /> {t('inbox.preview.viewFile')}
        </a>
      )}
      {a.tela === 'conversa' && (
        <form
          className="caixa-previa-resposta"
          onSubmit={(e) => {
            e.preventDefault()
            responde()
          }}
        >
          <textarea
            ref={campoResposta}
            value={resposta}
            onChange={(e) => setResposta(e.target.value)}
            placeholder={a.threadId ? t('inbox.preview.replyThread') : t('inbox.preview.replyConversation')}
            rows={3}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                responde()
              }
            }}
          />
          <div className="linha">
            {enviado && <span className="papel-texto-pronto pequeno">{t('inbox.preview.sent')}</span>}
            <span className="espaco" />
            <BotaoDitar ws={ws} campo={campoResposta} texto={resposta} muda={setResposta} />
            <Botao pequeno tipo="principal" icone="enviar" type="submit" disabled={!resposta.trim()}>
              {t('inbox.preview.reply')}
            </Botao>
          </div>
        </form>
      )}
      <footer className="caixa-previa-acoes">
        <Botao pequeno tipo="secundario" icone="externo" onClick={abre}>
          {rotuloAbrir} <kbd>↵</kbd>
        </Botao>
        {!item.pendente && (
          <Botao pequeno tipo="fantasma" icone="ok" onClick={arquiva}>
            {t('inbox.archive')} <kbd>E</kbd>
          </Botao>
        )}
      </footer>
      <p className="discreto pequeno caixa-previa-dica">
        <kbd>J</kbd> <kbd>K</kbd> {t('inbox.preview.keysHint')}
      </p>
    </aside>
  )
}

export function Aprovar({ id }: { id: string }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const ap = useEstado((e) => e.painel?.aprovacoes.find((a) => a.id === id))
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const decide = async (d: 'approved' | 'declined', como?: ComoAprovou) => {
    setOcupado(true)
    setErro('')
    try {
      await api.decide(ws, id, d, false, como, ap?.versao)
    } catch (e) {
      setErro(erroDaDecisao(e, () => recarrega().catch(() => {})))
    } finally {
      setOcupado(false)
    }
  }
  if (ap?.ferramenta === 'cofre_pedir') return <FormSegredo aprovacao={ap} compacto />
  return (
    <span className="linha">
      <BotaoAprovar
        pequeno
        irreversivel={ap?.irreversivel}
        disabled={ocupado}
        onAprova={(como) => decide('approved', como)}
      />
      <Botao pequeno tipo="fantasma" disabled={ocupado} onClick={() => decide('declined')}>
        {t('inbox.decline')}
      </Botao>
      {erro && (
        <span className="erro-texto pequeno" role="alert">
          {erro}
        </span>
      )}
    </span>
  )
}

function PedidoRapido() {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const [pedido, setPedido] = useState('')
  const campoPedido = useRef<HTMLInputElement>(null)
  const [para, setPara] = useState<string | null>(null)
  if (!painel) return null
  const agentes = painel.agentes.filter((a) => !a.pausado)
  const principal = agentes.find((a) => a.id === painel.workspace.ajustes.principalId)
  const alvo = agentes.find((a) => a.id === para) ?? principal ?? agentes[0]
  if (!alvo) return null
  const atalhos = painel.habilidades.filter((x) => !x.agenteId).slice(0, 3)
  const envia = async (texto = pedido) => {
    if (!texto.trim()) return
    const c =
      painel.conversas.find((x) => x.tipo === 'direta' && x.agenteId === alvo.id) ??
      (await api.conversaCom(ws, alvo.id))
    await api.envia(ws, c.id, texto.trim())
    setPedido('')
    vai(`/w/${ws}/c/${c.id}`)
  }
  return (
    <>
      <form
        className="pedido"
        onSubmit={(e) => {
          e.preventDefault()
          envia()
        }}
      >
        <span className="pedido-agente">
          <Escolha
            rotulo={t('inbox.ask.toWhich')}
            variante="fantasma"
            valor={alvo.id}
            opcoes={opcoesAgentes(agentes)}
            muda={setPara}
          />
        </span>
        <input
          ref={campoPedido}
          value={pedido}
          onChange={(e) => setPedido(e.target.value)}
          placeholder={t('inbox.ask.placeholder', { nome: alvo.nome })}
          aria-label={t('inbox.ask.label')}
        />
        <BotaoDitar ws={ws} campo={campoPedido} texto={pedido} muda={setPedido} />
        <button type="submit" className="enviar" aria-label={t('inbox.send')} disabled={!pedido.trim()}>
          <Icone nome="enviar" tamanho={17} />
        </button>
      </form>
      {atalhos.length > 0 && (
        <div className="filtros pedido-atalhos">
          {atalhos.map((x) => (
            <button
              key={x.id}
              type="button"
              className="pilula"
              onClick={() => envia(`/${x.nome}`)}
              title={x.descricao}
            >
              <Icone nome="raio" tamanho={12} /> {x.titulo}
            </button>
          ))}
        </div>
      )}
    </>
  )
}

function TrabalhandoAgora({ ativas }: { ativas: Execucao[] }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const conversas = useEstado((e) => e.painel?.conversas) ?? []
  const [tudo, setTudo] = useState(false)
  const { lista, escondidas, naFila } = agoraAVista(ativas, tudo)
  return (
    <section className="agora-faixa" aria-label={t('inbox.now.label')}>
      {lista.map((e) => {
        const a = agentes.find((x) => x.id === e.agenteId)
        if (!a) return null
        const feitos = e.passos.filter((p) => p.estado === 'feito').length
        const c = e.conversaId ?? conversas.find((x) => x.agenteId === a.id)?.id
        return (
          <div key={e.id} className="agora-item">
            <button
              type="button"
              className="agora-abre"
              onClick={() => c && vai(`/w/${ws}/c/${c}${e.threadId ? `/t/${e.threadId}` : ''}`)}
            >
              <Broto cor={a.cor} estado={a.estado} expressao={a.expressao} agenteId={a.id} tamanho={34} />
              <span className="item-textos">
                <span className="item-nome">{e.titulo}</span>
                <span className="item-sub papel-texto-ao-vivo">
                  {a.nome} ·{' '}
                  {e.estado === 'queued'
                    ? t('inbox.now.queued')
                    : t('inbox.now.since', { tempo: duracao(e.criadoEm) })}
                  {e.passos.length ? ` · ${t('inbox.now.steps', { feitos, n: e.passos.length })}` : ''}
                </span>
              </span>
            </button>
            <button
              type="button"
              className="botao-icone"
              aria-label={t('inbox.now.stopNamed', { titulo: e.titulo })}
              title={t('inbox.now.stop')}
              onClick={() => api.para(ws, e.id)}
            >
              <Icone nome="parar" tamanho={14} />
            </button>
          </div>
        )
      })}
      {(escondidas > 0 || tudo) && ativas.length > AGORA_A_VISTA && (
        <button
          type="button"
          className="link-botao agora-mais"
          aria-expanded={tudo}
          onClick={() => setTudo(!tudo)}
        >
          {tudo
            ? t('inbox.now.less')
            : `${t('inbox.now.more', { n: escondidas })}${naFila ? t('inbox.now.moreQueued', { n: naFila }) : ''}`}
        </button>
      )}
    </section>
  )
}

function AvisoDoLimite() {
  const { t } = useT()
  const uso = useEstado((e) => e.painel?.meuUso)
  const ws = useEstado((e) => e.ws) as string
  if (!uso?.limite || uso.gasto < uso.limite * 0.8) return null
  const no = uso.gasto >= uso.limite
  const v = (x: number) =>
    `US$ ${x.toLocaleString(idiomaAtual(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  return (
    <output className={`aviso-limite ${no ? 'no' : 'perto'}`}>
      <Icone nome="aviso" tamanho={16} />
      <span>
        <strong>{no ? t('inbox.limit.reached') : t('inbox.limit.near')}</strong>{' '}
        {t('inbox.limit.of', { gasto: v(uso.gasto), limite: v(uso.limite) })}{' '}
        {no
          ? uso.noLimite === 'parar'
            ? t('inbox.limit.stop')
            : t('inbox.limit.goOn')
          : t('inbox.limit.left', { valor: v(uso.limite - uso.gasto) })}
      </span>
      <button type="button" className="link-botao" onClick={() => vai(`/w/${ws}/equipe/governanca`)}>
        {t('inbox.limit.view')}
      </button>
    </output>
  )
}
