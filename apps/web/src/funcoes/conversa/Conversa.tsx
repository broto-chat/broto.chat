import { agentColor } from '@broto/tokens'
import {
  type Approval,
  type Conversation as Conv,
  canInChannel,
  canSpeak,
  type Message as Msg,
  type Participant,
} from '@broto/types'
import { ruleRequest } from '@broto/types/contract'
import { type CSSProperties, useMemo, useRef, useState } from 'react'
import { api, ErroApi } from '../../cliente/api'
import { rascunhos } from '../../cliente/rascunhoNoAparelho'
import { vai } from '../../cliente/rota'
import { muda, ouveAvisos, pega, useEstado } from '../../cliente/store'
import { emPausa, vaiComecar } from '../../comum/emPausa'
import { useT } from '../../comum/i18n'
import { ModeloAgente } from '../../comum/Modelo'
import { PerguntasDeOutroLugar } from '../../comum/PerguntasDeOutroLugar'
import { nomeDoAutor } from '../../comum/pecas'
import { meuContexto } from '../../comum/time'
import { useAvisos } from '../../ganchos/avisos'
import { useCarrega } from '../../ganchos/carga'
import { useAoAbrirConversa, useRolagemDaConversa } from '../../ganchos/conversa'
import { useRolaAte } from '../../ganchos/dom'
import { useEvento } from '../../ganchos/evento'
import { useDepois, useRelogio } from '../../ganchos/tempo'
import { Broto, reage } from '../../primitivas/Broto'
import { CartaoComPonteiro } from '../../primitivas/CartaoComPonteiro'
import { Icone } from '../../primitivas/Icone'
import { AgendadasDaConversa } from './AgendadasDaConversa'
import { AguardandoRespostas } from './AguardandoRespostas'
import { BaixarConversa } from './BaixarConversa'
import { CampoRascunho } from './CampoRascunho'
import { AvatarAutor, Bolha, PrecisaDeVoce, precisaSeparador, Separador } from './Chat'
import { fundoDe } from './fundoConversa'
import { LinhaNovas } from './LinhaNovas'
import { linkDaMensagem, mensagemDoLink, semMensagem } from './linkMensagem'
import { anuncio, decideRolagem, marcou, minha, primeiraNova, resumoChegadas, rotuloBotao } from './lugar'
import { PainelAgente, PainelCanal } from './PainelAgente'
import { ResumoDeVolta } from './ResumoDeVolta'
import { SeletorFundo, useFundos } from './SeletorFundo'
import { sugestoesPara } from './sugestoes'
import { VozNaConversa } from './voz/VozNaConversa'

const memoriaDeRota = import.meta.env.VITE_ROTA === 'memoria'

const junta = (m: Msg, ant: Msg | undefined) =>
  Boolean(
    ant &&
      ant.autorId === m.autorId &&
      ant.autorTipo === m.autorTipo &&
      m.criadoEm - ant.criadoEm < 120_000 &&
      !m.partes.some((p) => p.tipo === 'steps'),
  )

const nomeDe = (m: Msg) => {
  const p = pega().painel
  return p ? nomeDoAutor(m, p.agentes, p.membros, p.integracoes) : ''
}
const nomePessoa = () => pega().conta?.pessoa?.nome ?? ''

export function Conversa({
  id,
  thread,
  painel: painelAberto,
  alternaPainel,
}: {
  id: string
  thread: string | null
  painel: boolean
  alternaPainel: () => void
}) {
  const { t, plural } = useT()
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const execucoes = useEstado((e) => e.execucoes)
  const [conversa, setConversa] = useState<Conv | null>(null)
  const [participantes, setParticipantes] = useState<Participant[]>([])
  const [mensagens, setMensagens] = useState<Msg[] | null>(null)
  const [aprovacoes, setAprovacoes] = useState<Approval[]>([])
  const [digitando, setDigitando] = useState(false)
  const [erro, setErro] = useState('')
  const [busca, setBusca] = useState<string | null>(null)
  const [achado, setAchado] = useState(0)
  const [mais, setMais] = useState(false)
  useEvento('documento', 'keydown', (e) => e.key === 'Escape' && setMais(false), { ligado: mais })
  const rolagem = useRef<HTMLElement>(null)
  const [ligada, setLigada] = useState<string | null>(null)
  const [abertaEm] = useState(() => Date.now())
  useDepois(() => setLigada(null), ligada ? 2600 : null, [ligada])
  const colado = useRef(true)
  const [novasDesde, setNovasDesde] = useState<string | null>(null)
  const [chegaram, setChegaram] = useState<Msg[]>([])
  const [longe, setLonge] = useState(false)
  const [lendoResposta, setLendoResposta] = useState(false)
  const [anunciado, setAnunciado] = useState('')
  const relogioAviso = useRelogio()
  const avisa = (texto: string) => {
    setAnunciado('')
    relogioAviso.agenda(() => setAnunciado(texto), 50)
  }
  const abriu = useRef(false)
  const abertaNoInicio = useRef<string | null>(null)
  const fila = useRef<{
    n: number
    quem: string | null
    ultimo: number
    timer: ReturnType<typeof setTimeout> | null
  }>({ n: 0, quem: null, ultimo: 0, timer: null })

  useAoAbrirConversa(ws, id, () => {
    muda(() => ({ aberta: id }))
    let vivo = true
    const euAgora = pega().conta?.pessoa?.id ?? ''
    const naoLidas = pega().painel?.conversas.find((c) => c.id === id)?.naoLidas ?? 0
    abriu.current = false
    abertaNoInicio.current = null
    colado.current = true
    setNovasDesde(null)
    setChegaram([])
    setLendoResposta(false)
    const f = fila.current
    const anunciadas = new Set<string>()
    const anuncia = (m: Msg) => {
      f.n++
      if (!f.quem && marcou(m, nomePessoa())) f.quem = nomeDe(m)
      if (f.timer) return
      f.timer = setTimeout(
        () => {
          setAnunciado(anuncio(f.n, f.quem))
          f.n = 0
          f.quem = null
          f.ultimo = Date.now()
          f.timer = null
        },
        Math.max(500, 5000 - (Date.now() - f.ultimo)),
      )
    }
    Promise.all([api.conversa(ws, id), api.mensagens(ws, id), api.aprovacoes(ws)])
      .then(([c, ms, aps]) => {
        if (!vivo) return
        setConversa(c.conversa)
        setParticipantes(c.participantes)
        setMensagens(ms)
        setNovasDesde(primeiraNova(ms, naoLidas, euAgora))
        setAprovacoes(aps)
      })
      .catch((e) => {
        const semAcesso = e instanceof ErroApi && (e.status === 403 || e.status === 404)
        if (semAcesso) rascunhos.apagaDaConversa(ws, id)
        setErro(e.message)
      })
    api.lida(ws, id).catch(() => {})
    muda((e) =>
      e.painel
        ? {
            painel: {
              ...e.painel,
              conversas: e.painel.conversas.map((c) => (c.id === id ? { ...c, naoLidas: 0 } : c)),
            },
          }
        : {},
    )
    const para = ouveAvisos((a) => {
      if (a.tipo === 'mensagem' && a.conversaId === id) {
        if (a.mensagem.threadId) {
          setMensagens(
            (ms) =>
              ms?.map((m) =>
                m.id === a.mensagem.threadId ? { ...m, respostas: (m.respostas ?? 0) + 1 } : m,
              ) ?? ms,
          )
        } else {
          setMensagens((ms) => (ms && !ms.some((m) => m.id === a.mensagem.id) ? [...ms, a.mensagem] : ms))
          const m = a.mensagem
          if (!minha(m, euAgora) && !anunciadas.has(m.id)) {
            anunciadas.add(m.id)
            anuncia(m)
            if (!colado.current) {
              setChegaram((l) => (l.some((x) => x.id === m.id) ? l : [...l, m]))
              setNovasDesde((d) => d ?? m.id)
            }
          }
          api.lida(ws, id).catch(() => {})
        }
      }
      if (a.tipo === 'mensagem-alterada' && a.conversaId === id)
        setMensagens(
          (ms) =>
            ms?.map((m) => (m.id === a.mensagem.id ? { ...a.mensagem, respostas: m.respostas } : m)) ?? ms,
        )
      if (a.tipo === 'aprovacao')
        setAprovacoes((l) => [a.aprovacao, ...l.filter((x) => x.id !== a.aprovacao.id)])
      if (a.tipo === 'conversa' && a.conversa.id === id) {
        setConversa((c) => (c ? { ...c, ...a.conversa } : c))
        api
          .conversa(ws, id)
          .then((c) => setParticipantes(c.participantes))
          .catch(() => {})
      }
    })
    return () => {
      vivo = false
      para()
      if (f.timer) clearTimeout(f.timer)
      f.timer = null
      f.n = 0
      f.quem = null
      muda(() => ({ aberta: null }))
    }
  })

  const ativas = Object.values(execucoes).filter(
    (e) => e.conversaId === id && !e.threadId && ['queued', 'running', 'waiting'].includes(e.estado),
  )
  const pendentes = [
    ...aprovacoes.filter((a) => a.estado === 'pending' && a.conversaId === id),
    ...(conversa?.tipo === 'direct' && conversa.agenteId
      ? (painel?.aprovacoes ?? []).filter(
          (a) => a.estado === 'pending' && a.agenteId === conversa.agenteId && a.conversaId !== id,
        )
      : []),
  ].filter((a, i, l) => l.findIndex((x) => x.id === a.id) === i)

  useRolagemDaConversa(() => {
    const r = rolagem.current
    if (!r || !mensagens) return
    if (!abriu.current) {
      abriu.current = true
      const pedida = memoriaDeRota ? null : mensagemDoLink(location.search)
      const alvo = pedida ? document.getElementById(`msg-${pedida}`) : null
      if (pedida) history.replaceState(null, '', semMensagem(location.pathname, location.search))
      if (alvo && pedida) {
        r.scrollTop = alvo.offsetTop - (r.clientHeight - alvo.offsetHeight) / 2
        colado.current = false
        setLonge(true)
        setLigada(pedida)
        return
      }
      const linha = document.getElementById('linha-novas')
      if (linha && r.scrollHeight - linha.offsetTop > 2 * r.clientHeight) {
        r.scrollTop = linha.offsetTop - 12
        colado.current = false
        setLonge(true)
      } else r.scrollTop = r.scrollHeight
      return
    }
    const ultima = mensagens[mensagens.length - 1]
    const el = ultima ? document.getElementById(`msg-${ultima.id}`) : null
    const acao = decideRolagem({
      noFim: colado.current,
      lendoResposta,
      minha: Boolean(ultima && minha(ultima, eu) && colado.current),
      deAgente: ultima?.autorTipo === 'agent',
      alturaUltima: el?.offsetHeight ?? 0,
      visivel: r.clientHeight,
      jaAbriu: Boolean(ultima && abertaNoInicio.current === ultima.id),
    })
    if (acao === 'fim') r.scrollTop = r.scrollHeight
    if (acao === 'inicio' && el && ultima) {
      abertaNoInicio.current = ultima.id
      r.scrollTop = el.offsetTop - 12
      colado.current = false
      setLendoResposta(true)
    }
  }, [mensagens, ativas.length, pendentes.length, digitando, lendoResposta])

  const vaiAoFim = () => {
    const r = rolagem.current
    if (!r) return
    const linha = document.getElementById('linha-novas')
    const naLinha = !lendoResposta && linha && linha.offsetTop - 12 > r.scrollTop + r.clientHeight
    const top = naLinha ? linha.offsetTop - 12 : r.scrollHeight
    const reduzido = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    r.scrollTo({ top, behavior: reduzido ? 'auto' : 'smooth' })
    if (!naLinha) {
      colado.current = true
      setLendoResposta(false)
      setChegaram([])
    }
  }

  const agente = useMemo(
    () => (conversa?.agenteId ? (painel?.agentes.find((a) => a.id === conversa.agenteId) ?? null) : null),
    [conversa, painel],
  )

  useEvento('janela', 'keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault()
      setBusca((b) => b ?? '')
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'ArrowDown') {
      const t = e.target as HTMLElement | null
      if (!t?.closest('textarea, input, [contenteditable="true"]')) e.preventDefault()
      vaiAoFim()
    }
  })
  const termo = busca?.trim().toLowerCase() ?? ''
  const achados = useMemo(
    () =>
      termo && mensagens
        ? mensagens.filter((m) => m.texto.toLowerCase().includes(termo)).map((m) => m.id)
        : [],
    [termo, mensagens],
  )
  const atual = achados.length
    ? achados[((achado % achados.length) + achados.length) % achados.length]
    : undefined
  useRolaAte(
    () => {
      if (!atual) return null
      colado.current = false
      return document.getElementById(`msg-${atual}`)
    },
    [atual],
    { block: 'center' },
  )
  const [fundos] = useFundos(ws)
  if (erro) return <p className="pagina erro-texto">{erro}</p>
  if (!conversa || !mensagens || !painel) return <div className="carregando" aria-busy="true" />

  const canal = conversa.tipo === 'channel'
  const variasVozes =
    canal || new Set(mensagens.filter((x) => x.autorTipo === 'agent').map((x) => x.autorId)).size > 1
  const ctx = meuContexto(painel, eu)
  const podeCanal = (acao: 'enviar' | 'chamar') =>
    !canal || canInChannel(acao, eu, ctx, conversa.permissoes ?? []).pode
  const podeEnviar = podeCanal('enviar')
  const podeChamar = podeCanal('chamar')
  const podeFalarAqui = !agente || canSpeak(eu, agente, ctx)
  const nomeConversa = canal ? `#${conversa.nome}` : (agente?.nome ?? conversa.nome)
  const corDoFundo = !canal && agente ? (agentColor[agente.cor] ?? 'var(--acento)') : 'var(--acento)'
  const comoFiz = painel.workspace.ajustes.comoFizAberto
  const semPedido = !mensagens.some((m) => m.autorTipo === 'person')
  const pensando = agente && (agente.estado === 'thinking' || ativas.some((e) => vaiComecar(e)))
  const ultimaDoAgente = ativas.length
    ? undefined
    : [...mensagens].reverse().find((m) => m.autorTipo === 'agent')
  const chegadas = resumoChegadas(chegaram, nomeDe, nomePessoa())
  const rotulo = rotuloBotao(chegadas, lendoResposta)
  const mostraBotao = lendoResposta || chegadas.n > 0 || longe

  return (
    <div className="conversa-tela">
      <section className="conversa-coluna">
        <header className="conversa-topo">
          <button
            type="button"
            className="conversa-topo-botao so-celular"
            aria-label={t('shell.top.back')}
            onClick={() => history.back()}
          >
            <Icone nome="esquerda" tamanho={18} />
          </button>
          {agente ? (
            <Broto
              cor={agente.cor}
              agenteId={agente.id}
              estado={agente.estado}
              expressao={agente.expressao}
              tamanho={30}
            />
          ) : (
            <span className="conversa-topo-hash" aria-hidden="true">
              #
            </span>
          )}
          <h1 aria-label={nomeConversa}>{agente && !canal ? agente.nome : conversa.nome}</h1>
          {(agente?.funcao || (canal && conversa.descricao)) && (
            <span className="conversa-topo-funcao">{agente ? agente.funcao : conversa.descricao}</span>
          )}
          <span className="espaco" />
          {canal && participantes.length > 0 && (
            <span className="conversa-topo-gente">
              <span aria-hidden="true">
                {participantes.slice(0, 4).map((p) => (
                  <AvatarAutor key={p.id} tipo={p.tipo} id={p.id} tamanho={22} />
                ))}
              </span>
              {plural('chat.header.inChannel', participantes.length)}
            </span>
          )}
          <button
            type="button"
            className="conversa-topo-botao"
            aria-label={t('chat.search.open')}
            title={t('chat.search.open')}
            aria-expanded={busca !== null}
            onClick={() => setBusca((v) => (v === null ? '' : null))}
          >
            <Icone nome="busca" tamanho={17} />
          </button>
          <div className="conversa-topo-mais">
            <button
              type="button"
              className="conversa-topo-botao"
              aria-label={t('chat.header.more')}
              title={t('chat.header.more')}
              aria-expanded={mais}
              onClick={() => setMais((v) => !v)}
            >
              <Icone nome="pontos" tamanho={17} />
            </button>
            {mais && (
              <button
                type="button"
                className="fundo-transparente"
                aria-label={t('chat.search.close')}
                tabIndex={-1}
                onClick={() => setMais(false)}
              />
            )}
            <div className="menu conversa-menu" hidden={!mais}>
              <BaixarConversa
                ws={ws}
                conversaId={id}
                threadId={null}
                vazia={mensagens.length === 0}
                className="busca-conversa-abre exporta-conversa"
                rotulo={t('chat.download.conversation')}
                tamanho={15}
              />
              <SeletorFundo ws={ws} conversaId={id} cor={corDoFundo} />
              {agente && <VozNaConversa ws={ws} conversaId={id} agente={agente} />}
            </div>
          </div>
          <button
            type="button"
            className="conversa-topo-detalhes"
            aria-pressed={painelAberto}
            title={painelAberto ? t('shell.top.closePanelKey') : t('shell.top.openPanelKey')}
            onClick={alternaPainel}
          >
            <Icone nome="painel" tamanho={16} />
            <span>{t('chat.header.details')}</span>
          </button>
        </header>
        {busca !== null && (
          <form
            className="busca-conversa"
            onSubmit={(e) => {
              e.preventDefault()
              setAchado((n) => n + 1)
            }}
          >
            <Icone nome="busca" tamanho={15} />
            <input
              autoFocus
              value={busca}
              onChange={(e) => {
                setBusca(e.target.value)
                setAchado(0)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setBusca(null)
                if (e.key === 'Enter' && e.shiftKey) {
                  e.preventDefault()
                  setAchado((n) => n - 1)
                }
              }}
              placeholder={t('chat.search.in', { nome: nomeConversa })}
              aria-label={t('chat.search.label')}
            />
            <span className="discreto pequeno">
              {termo
                ? achados.length
                  ? t('chat.search.position', { i: achados.indexOf(atual ?? '') + 1, n: achados.length })
                  : t('chat.search.nothing')
                : ''}
            </span>
            <button
              type="button"
              className="botao-icone"
              aria-label={t('chat.search.previous')}
              disabled={!achados.length}
              onClick={() => setAchado((n) => n - 1)}
            >
              <Icone nome="cima" tamanho={15} />
            </button>
            <button
              type="button"
              className="botao-icone"
              aria-label={t('chat.search.next')}
              disabled={!achados.length}
              onClick={() => setAchado((n) => n + 1)}
            >
              <Icone nome="baixo" tamanho={15} />
            </button>
            <button
              type="button"
              className="botao-icone"
              aria-label={t('chat.search.close')}
              onClick={() => setBusca(null)}
            >
              <Icone nome="x" tamanho={15} />
            </button>
          </form>
        )}
        <div
          className="lugar-area fundo-conversa"
          data-fundo={fundoDe(fundos, id)}
          style={{ '--fundo-cor': corDoFundo } as CSSProperties}
        >
          <section
            className="linha-tempo"
            ref={rolagem}
            // biome-ignore lint/a11y/noNoninteractiveTabindex: the list scrolls by keyboard and Esc removes the "New" line
            tabIndex={0}
            aria-label={t('chat.messagesOf', { nome: nomeConversa })}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && e.target === e.currentTarget) setNovasDesde(null)
            }}
            onScroll={(e) => {
              const r = e.currentTarget
              const dist = r.scrollHeight - r.scrollTop - r.clientHeight
              colado.current = dist < 80
              const l = dist > r.clientHeight
              if (l !== longe) setLonge(l)
              if (colado.current) {
                if (chegaram.length) setChegaram([])
                if (lendoResposta) setLendoResposta(false)
              }
            }}
          >
            {semPedido && agente && (
              <CartaoComPonteiro agente={agente} className="vazio-agente">
                <Broto
                  cor={agente.cor}
                  estado={agente.estado}
                  expressao={digitando ? 'attentif' : agente.expressao}
                  olhar={digitando ? 'baixo' : undefined}
                  agenteId={agente.id}
                  tamanho={96}
                  seguir={!digitando}
                  interativo
                  reacao="piscadinha"
                />
                <h2>
                  <span className="vazio-cinza">{t('chat.empty.ready', { nome: agente.nome })}</span>
                  <br />
                  {t('chat.empty.askBefore', {
                    nome: agente.nome.length > 10 ? t('chat.empty.theAgent') : agente.nome,
                  })}{' '}
                  <em className="palavra-viva">{t('chat.empty.work')}</em>.
                </h2>
                <p className="discreto">{agente.funcao || t('chat.empty.defaultRole')}</p>
                <div className="vazio-sugestoes">
                  {sugestoesPara(agente).map((s) => (
                    <button key={s} type="button" className="sugestao" onClick={() => api.envia(ws, id, s)}>
                      {s}
                    </button>
                  ))}
                  {painel.habilidades
                    .filter((h) => !h.agenteId || h.agenteId === agente.id)
                    .slice(0, 2)
                    .map((h) => (
                      <button
                        key={h.id}
                        type="button"
                        className="sugestao"
                        onClick={() => api.envia(ws, id, `/${h.nome}`)}
                      >
                        <Icone nome="raio" tamanho={12} /> /{h.nome}
                      </button>
                    ))}
                </div>
              </CartaoComPonteiro>
            )}
            {canal && mensagens.length === 0 && (
              <div className="vazio-agente">
                <span className="canal-icone enorme">
                  <Icone nome="hash" tamanho={34} />
                </span>
                <h2>
                  <span className="vazio-cinza">#{conversa.nome}</span>
                  <br />
                  {t('chat.empty.channelStart')}
                </h2>
                <p className="discreto">{t('chat.empty.channelHint')}</p>
              </div>
            )}
            {mensagens.map((m, i) => {
              const ant = mensagens[i - 1]
              const sep = precisaSeparador(m, ant)
              return (
                <div
                  key={m.id}
                  id={`msg-${m.id}`}
                  className={`linha-msg ${m.criadoEm > abertaEm ? `chega chega-${m.autorTipo}` : ''} ${achados.includes(m.id) ? 'achada' : ''} ${m.id === atual ? 'achada-atual' : ''} ${m.id === ligada ? 'msg-ligada' : ''}`}
                >
                  {sep && <Separador em={m.criadoEm} />}
                  {m.id === novasDesde && <LinhaNovas />}
                  <Bolha
                    m={m}
                    aprovacoes={aprovacoes}
                    canal={variasVozes}
                    agrupada={!sep && junta(m, ant)}
                    comoFizAberto={comoFiz}
                    abreThread={(t) => vai(`/w/${ws}/c/${id}/t/${t}`)}
                    edita={(mid, t) => api.editaMensagem(ws, mid, t)}
                    aoEditar={agente ? () => reage(agente.id, 'inclina-curioso') : undefined}
                    refaz={m.id === ultimaDoAgente?.id ? () => api.refaz(ws, id).catch(() => {}) : undefined}
                    viraRegra={
                      conversa.tipo === 'direct' && agente?.acessos.comandos === 'escrever'
                        ? (t) => api.envia(ws, id, ruleRequest(t)).catch(() => {})
                        : undefined
                    }
                    link={memoriaDeRota ? undefined : linkDaMensagem(location.origin, ws, id, m.id)}
                  />
                </div>
              )
            })}
            {pensando && (
              <output className="pensando-linha" aria-label={t('chat.thinking.label', { nome: agente.nome })}>
                <Broto cor={agente.cor} agenteId={agente.id} estado="thinking" tamanho={28} />
                <span className="pensando-texto">
                  {agente.atividade || t('chat.thinking.default')}
                  <span className="reticencias" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                </span>
              </output>
            )}
          </section>
          {mostraBotao && (
            <button
              type="button"
              className={`ir-fim${rotulo.texto ? ' pilula' : ''}${lendoResposta ? ' fim-resposta' : chegadas.marcaram ? ' marcada' : ''}`}
              aria-label={rotulo.aria}
              title={t('chat.jump.title')}
              onClick={vaiAoFim}
            >
              <Icone nome="baixo" tamanho={14} />
              {rotulo.texto && <span className="ir-fim-conta">{rotulo.texto}</span>}
              {!lendoResposta && chegadas.n > 0 && (
                <span className="ir-fim-quem">
                  {chegadas.marcaram ? t('chat.jump.mentioned') : chegadas.quem}
                </span>
              )}
            </button>
          )}
        </div>
        <output className="so-leitor">{anunciado}</output>

        <div className="conversa-rodape">
          <ResumoDeVolta />
          <PrecisaDeVoce aprovacoes={pendentes} />
          {conversa.tipo === 'direct' && conversa.agenteId && (
            <PerguntasDeOutroLugar agenteId={conversa.agenteId} conversaId={id} />
          )}
          <AguardandoRespostas
            ativas={pendentes.length ? ativas.filter((e) => e.estado !== 'waiting') : ativas}
          />
          {!podeEnviar || !podeFalarAqui ? (
            <p className="campo-bloqueado">
              <Icone nome="cadeado" tamanho={14} />
              {!podeEnviar
                ? t('chat.blocked.cannotSend', { nome: conversa.nome })
                : t('chat.blocked.cannotTalk', { nome: agente?.nome ?? t('chat.blocked.thisAgent') })}{' '}
              {canal ? t('chat.blocked.askChannel') : t('chat.blocked.askAgent')}
            </p>
          ) : (
            <>
              <AgendadasDaConversa ws={ws} conversaId={id} threadId={null} />
              <CampoRascunho
                chave={{ pessoa: eu, ws, conversa: id, thread: null }}
                anuncia={avisa}
                agenda={async (texto, quando) => {
                  await api.agendaMensagem(ws, id, texto, quando)
                  avisa(t('chat.compose.scheduled'))
                }}
                para={nomeConversa}
                agente={agente}
                onDigitando={setDigitando}
                trabalhando={ativas.some((e) => e.estado !== 'waiting' && !emPausa(e))}
                parar={() => {
                  for (const e of ativas) if (e.estado !== 'waiting' && !emPausa(e)) api.para(ws, e.id)
                }}
                anexa={(f) => api.anexa(ws, id, f)}
                envia={async (texto, anexos, voz) => {
                  colado.current = true
                  setNovasDesde(null)
                  setChegaram([])
                  setLendoResposta(false)
                  await api.envia(ws, id, texto, null, anexos, voz)
                }}
                placeholder={
                  canal
                    ? podeChamar
                      ? t('chat.compose.channelPlaceholder', { nome: nomeConversa })
                      : t('chat.compose.channelNoCall', { nome: nomeConversa })
                    : undefined
                }
              />
            </>
          )}
          {agente && <ModeloAgente agente={agente} />}
        </div>
      </section>

      {thread ? (
        <Thread
          conversaId={id}
          threadId={thread}
          anuncia={avisa}
          aprovacoes={aprovacoes}
          canal={variasVozes}
          fecha={() => vai(`/w/${ws}/c/${id}`)}
        />
      ) : painelAberto ? (
        agente ? (
          <PainelAgente key={agente.id} agenteId={agente.id} />
        ) : canal ? (
          <PainelCanal conversa={conversa} participantes={participantes} />
        ) : null
      ) : null}
    </div>
  )
}

function Thread({
  conversaId,
  threadId,
  anuncia,
  aprovacoes,
  canal,
  fecha,
}: {
  conversaId: string
  threadId: string
  anuncia: (texto: string) => void
  aprovacoes: Approval[]
  canal: boolean
  fecha: () => void
}) {
  const { t, plural } = useT()
  const ws = useEstado((e) => e.ws) as string
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const comoFiz = useEstado((e) => e.painel?.workspace.ajustes.comoFizAberto ?? false)
  const [ms, setMs] = useState<Msg[]>([])
  useCarrega(() => api.mensagens(ws, conversaId, threadId).then(setMs), [ws, conversaId, threadId])
  useAvisos((a) => {
    if (a.tipo === 'mensagem' && a.mensagem.threadId === threadId)
      setMs((l) => (l.some((m) => m.id === a.mensagem.id) ? l : [...l, a.mensagem]))
  })
  return (
    <aside className="painel-direito" aria-label={t('chat.thread.title')}>
      <header className="painel-topo">
        <span className="painel-titulo">{t('chat.thread.title')}</span>
        <span className="discreto pequeno">{plural('chat.thread.replies', Math.max(0, ms.length - 1))}</span>
        <span className="espaco" />
        <BaixarConversa
          ws={ws}
          conversaId={conversaId}
          threadId={threadId}
          vazia={ms.length === 0}
          className="topo-botao topo-botao-32"
          rotulo={t('chat.download.thread')}
          tamanho={16}
        />
        <button type="button" className="topo-botao" aria-label={t('chat.thread.close')} onClick={fecha}>
          <Icone nome="x" tamanho={16} />
        </button>
      </header>
      <div className="linha-tempo estreita">
        {ms.map((m, i) => (
          <Bolha
            key={m.id}
            m={m}
            aprovacoes={aprovacoes}
            canal={canal}
            agrupada={junta(m, ms[i - 1])}
            comoFizAberto={comoFiz}
          />
        ))}
      </div>
      <div className="conversa-rodape">
        <AgendadasDaConversa ws={ws} conversaId={conversaId} threadId={threadId} />
        <CampoRascunho
          chave={{ pessoa: eu, ws, conversa: conversaId, thread: threadId }}
          anuncia={anuncia}
          para={t('chat.thread.to')}
          placeholder={t('chat.thread.reply')}
          envia={async (texto) => {
            await api.envia(ws, conversaId, texto, threadId)
          }}
          agenda={async (texto, quando) => {
            await api.agendaMensagem(ws, conversaId, texto, quando, threadId)
            anuncia(t('chat.compose.scheduled'))
          }}
        />
      </div>
    </aside>
  )
}
