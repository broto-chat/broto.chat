import {
  type Aprovacao,
  EMOJIS_DE_REACAO,
  type Mensagem as Msg,
  type Parte,
  type Passo,
  resumoEstragado,
  tamanhoLegivel,
} from '@broto/tipos'
import { corBroto } from '@broto/tokens'
import { type ReactNode, useState } from 'react'
import { api, erroDaDecisao } from '../../cliente/api'
import { recarrega, useEstado } from '../../cliente/store'
import { FormAjudaTela } from '../../comum/AjudaNaTela'
import {
  CartaoEnquete,
  CartaoEscolhas,
  CartaoFala,
  CartaoMemoria,
  CartaoMudanca,
  CartaoPagina,
  FormPergunta,
  FormSegredo,
} from '../../comum/Cartoes'
import { CartaoDelegacao } from '../../comum/Delegacao'
import { ErroConta } from '../../comum/ErroConta'
import { CartaoProposta } from '../../comum/Gestao'
import { nomeDoAutor } from '../../comum/pecas'
import { aprovo, cuidaDe } from '../../comum/time'
import { useLembraPendentes } from '../../ganchos/aprovacoes'
import { BotaoAprovar, type ComoAprovou } from '../../primitivas/BotaoAprovar'
import { Broto } from '../../primitivas/Broto'
import { hora, iniciais } from '../../primitivas/base'
import { relogio } from '../../primitivas/gravador'
import { Icone } from '../../primitivas/Icone'
import { Texto } from '../../primitivas/Texto'
import { CartaoAprovacao, lembraPendente } from './CartaoAprovacao'
import { PreviaDeLink } from './PreviaLink'
import { primeiroLink } from './primeiroLink'

const origemPropria = typeof location === 'undefined' ? '' : location.origin

function dataSeparador(t: number) {
  const d = new Date(t)
  const hoje = new Date().setHours(0, 0, 0, 0)
  if (t >= hoje) return `Hoje, ${hora(t)}`
  if (t >= hoje - 864e5) return `Ontem, ${hora(t)}`
  return `${d
    .toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' })
    .replace(/\./g, '')}, ${hora(t)}`
}

export const precisaSeparador = (m: Msg, ant: Msg | undefined) =>
  !ant ||
  m.criadoEm - ant.criadoEm > 3_600_000 ||
  new Date(m.criadoEm).getDate() !== new Date(ant.criadoEm).getDate()

export function Separador({ em }: { em: number }) {
  return (
    <div className="separador-data">
      <time dateTime={new Date(em).toISOString()}>{dataSeparador(em)}</time>
    </div>
  )
}

export function CartaoPassos({ itens, aberto: inicial }: { itens: Passo[]; aberto: boolean }) {
  const [aberto, setAberto] = useState(inicial)
  const feitos = itens.filter((p) => p.estado === 'feito').length
  const falhou = itens.some((p) => p.estado === 'falhou')
  const rodando = itens.some((p) => p.estado === 'rodando')
  const ms = itens.length > 1 ? (itens.at(-1)?.em ?? 0) - (itens[0]?.em ?? 0) : 0
  const tempo =
    ms >= 60_000 ? `${Math.round(ms / 60_000)} min` : ms >= 1000 ? `${Math.round(ms / 1000)} s` : ''
  return (
    <div className={`cartao-passos ${aberto ? 'aberto' : ''}`}>
      <button
        type="button"
        className="cartao-passos-topo"
        aria-expanded={aberto}
        onClick={() => setAberto((v) => !v)}
      >
        {rodando ? (
          <span className="girando" />
        ) : (
          <Icone
            nome={falhou ? 'falhou' : 'feito'}
            tamanho={16}
            className={falhou ? 'papel-texto-erro' : ''}
          />
        )}
        <span>
          {rodando
            ? `${feitos} de ${itens.length} ${itens.length === 1 ? 'passo' : 'passos'}`
            : `${itens.length} ${itens.length === 1 ? 'passo' : 'passos'}`}
          {tempo ? ` · ${tempo}` : ''}
        </span>
        <Icone nome={aberto ? 'baixo' : 'direita'} tamanho={14} />
      </button>
      {aberto && (
        <ol>
          {itens.map((p, i) => (
            <li key={i} className={`passo-linha passo-${p.estado}`}>
              {p.estado === 'rodando' ? (
                <span className="girando pequeno" />
              ) : (
                <Icone
                  nome={p.estado === 'feito' ? 'ok' : p.estado === 'falhou' ? 'x' : 'cadeado'}
                  tamanho={13}
                />
              )}
              <Texto texto={p.texto} />
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

export function CartaoArquivo({ parte }: { parte: Extract<Parte, { tipo: 'entrega' }> }) {
  const ws = useEstado((e) => e.ws) as string
  const url = api.urlEntrega(ws, parte.entregaId)
  const resumo = resumoEstragado(parte.resumo) ? '' : parte.resumo
  if (['webm', 'mp4', 'm4v', 'mov'].includes(parte.formato))
    return (
      <figure className="imagem-entregue video-entregue">
        <video src={url} controls preload="metadata">
          <track kind="captions" />
        </video>
        <figcaption>
          <a href={url} download title="Baixar">
            {resumo ? `${parte.titulo} · ${resumo}` : parte.titulo}
          </a>
        </figcaption>
      </figure>
    )
  if (['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(parte.formato))
    return (
      <figure className="imagem-entregue">
        <a href={url} target="_blank" rel="noreferrer" title={parte.titulo}>
          <img src={url} alt={parte.titulo} loading="lazy" />
        </a>
        <figcaption>{resumo ? `${parte.titulo} · ${resumo}` : parte.titulo}</figcaption>
      </figure>
    )
  return (
    <div className="cartao-arquivo">
      <span className="arquivo-icone">
        <Icone nome="arquivo" tamanho={18} />
      </span>
      <span className="arquivo-textos">
        <span className="arquivo-nome">{parte.titulo}</span>
        <span className="arquivo-sub">
          {parte.formato.toUpperCase()}
          {resumo ? ` · ${resumo}` : ''}
        </span>
      </span>
      <a className="botao-icone" href={url} download aria-label={`Baixar ${parte.titulo}`} title="Baixar">
        <Icone nome="download" tamanho={16} />
      </a>
      <a
        className="botao-icone"
        href={url}
        target="_blank"
        rel="noreferrer"
        aria-label={`Abrir ${parte.titulo}`}
        title="Abrir"
      >
        <Icone nome="externo" tamanho={16} />
      </a>
    </div>
  )
}

export function AvatarAutor({
  tipo,
  id,
  tamanho = 30,
}: {
  tipo: Msg['autorTipo']
  id: string | null
  tamanho?: number
}) {
  const agente = useEstado((e) =>
    tipo === 'agente' ? e.painel?.agentes.find((a) => a.id === id) : undefined,
  )
  const pessoa = useEstado((e) =>
    tipo === 'pessoa' ? e.painel?.membros.find((m) => m.id === id) : undefined,
  )
  if (agente)
    return (
      <Broto
        cor={agente.cor}
        estado={agente.estado}
        expressao={agente.expressao}
        agenteId={agente.id}
        tamanho={tamanho}
      />
    )
  return (
    <span className="avatar-pessoa" style={{ width: tamanho, height: tamanho, fontSize: tamanho * 0.36 }}>
      {tipo === 'sistema' ? (
        <Icone nome="ia" tamanho={tamanho * 0.5} />
      ) : tipo === 'integracao' ? (
        <Icone nome="tomada" tamanho={tamanho * 0.5} />
      ) : (
        iniciais(pessoa?.nome ?? '?')
      )}
    </span>
  )
}

export function Bolha({
  m,
  aprovacoes,
  canal,
  agrupada,
  comoFizAberto,
  abreThread,
  edita,
  aoEditar,
  refaz,
  viraRegra,
  link,
}: {
  m: Msg
  aprovacoes: Aprovacao[]
  canal: boolean
  agrupada: boolean
  comoFizAberto: boolean
  abreThread?: ((id: string) => void) | undefined
  edita?: ((id: string, texto: string) => Promise<unknown>) | undefined
  aoEditar?: (() => void) | undefined
  refaz?: (() => void) | undefined
  viraRegra?: ((texto: string) => void) | undefined
  link?: string | undefined
}) {
  const painel = useEstado((e) => e.painel)
  const conta = useEstado((e) => e.conta)
  const [copiado, setCopiado] = useState(false)
  const [linkCopiado, setLinkCopiado] = useState(false)
  const [editando, setEditando] = useState<string | null>(null)
  const [paleta, setPaleta] = useState(false)
  const ws = useEstado((e) => e.ws)
  if (!painel) return null
  const eu = conta?.pessoa?.id
  const reage = (emoji: string) => {
    setPaleta(false)
    if (ws) api.reage(ws, m.id, emoji).catch(() => {})
  }
  const nomeDe = (q: { tipo: 'pessoa' | 'agente'; id: string }) =>
    q.tipo === 'pessoa' && q.id === eu
      ? 'você'
      : q.tipo === 'agente'
        ? (painel.agentes.find((a) => a.id === q.id)?.nome ?? 'um agente')
        : (painel.membros.find((p) => p.id === q.id)?.nome ?? 'alguém')
  const minha = m.autorTipo === 'pessoa' && m.autorId === eu
  const sistema = m.autorTipo === 'sistema'
  const agente = m.autorTipo === 'agente' ? painel.agentes.find((a) => a.id === m.autorId) : undefined
  const nome = nomeDoAutor(m, painel.agentes, painel.membros, painel.integracoes)
  const primeiro = conta?.pessoa?.nome.split(' ')[0]?.toLowerCase()
  const mostraAutor = canal && !minha && !agrupada
  const corNome = agente && agente.cor in corBroto ? `var(--nome-${agente.cor})` : undefined

  const passos = m.partes.filter((p) => p.tipo === 'passos')
  const dentro: ReactNode[] = []
  const fora: ReactNode[] = []
  m.partes.forEach((p, i) => {
    if (p.tipo === 'entrega') dentro.push(<CartaoArquivo key={i} parte={p} />)
    else if (p.tipo === 'memoria') dentro.push(<CartaoMemoria key={i} parte={p} />)
    else if (p.tipo === 'pagina') dentro.push(<CartaoPagina key={i} parte={p} />)
    else if (p.tipo === 'delegacao') dentro.push(<CartaoDelegacao key={i} delegacaoId={p.delegacaoId} />)
    else if (p.tipo === 'fala') dentro.push(<CartaoFala key={i} parte={p} />)
    else if (p.tipo === 'mudanca') dentro.push(<CartaoMudanca key={i} parte={p} />)
    else if (p.tipo === 'proposta') dentro.push(<CartaoProposta key={i} id={p.propostaId} />)
    else if (p.tipo === 'erro') dentro.push(<ErroConta key={i} texto={p.texto} codigo={p.codigo} compacto />)
    else if (p.tipo === 'escolhas') fora.push(<CartaoEscolhas key={i} mensagemId={m.id} parte={p} />)
    else if (p.tipo === 'enquete') fora.push(<CartaoEnquete key={i} mensagemId={m.id} parte={p} />)
    else if (p.tipo === 'anexo') dentro.push(<AnexoNaMensagem key={i} anexo={p} />)
    else if (p.tipo === 'aprovacao') {
      const ap = aprovacoes.find((a) => a.id === p.aprovacaoId)
      if (ap && ap.estado !== 'pendente') fora.push(<CartaoAprovacao key={i} ap={ap} />)
    }
  })
  const linkDaPrevia = m.autorTipo !== 'sistema' ? primeiroLink(m.texto, origemPropria) : null
  if (linkDaPrevia) dentro.push(<PreviaDeLink key="previa" url={linkDaPrevia} />)
  const temBolha = Boolean(m.texto.trim()) || dentro.length > 0

  if (sistema)
    return (
      <div className="msg-sistema">
        <Texto texto={m.texto} />
      </div>
    )

  return (
    <article
      className={`msg ${minha ? 'msg-minha' : 'msg-outra'} ${agrupada ? 'agrupada' : ''} ${canal ? 'no-canal' : ''}`}
    >
      {canal && !minha && (
        <span className="msg-avatar">
          {!agrupada && <AvatarAutor tipo={m.autorTipo} id={m.autorId} tamanho={36} />}
        </span>
      )}
      <div className="msg-coluna">
        {mostraAutor && (
          <span className="msg-nome" style={corNome ? { color: corNome } : undefined}>
            {nome}
            {m.autorTipo === 'integracao' && <span className="chip-mcp">app</span>}
          </span>
        )}
        {canal && minha && !agrupada && null}
        {editando !== null ? (
          <form
            className="bolha bolha-editando"
            onSubmit={async (e) => {
              e.preventDefault()
              if (!editando.trim() || !edita) return
              await edita(m.id, editando.trim())
              setEditando(null)
            }}
          >
            <textarea
              autoFocus
              value={editando}
              rows={Math.min(8, editando.split('\n').length + 1)}
              onChange={(e) => setEditando(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setEditando(null)
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  e.currentTarget.form?.requestSubmit()
                }
              }}
              aria-label="Editar mensagem"
            />
            <span className="linha">
              <button
                type="button"
                className="botao botao-fantasma botao-p"
                onClick={() => setEditando(null)}
              >
                Cancelar
              </button>
              <button type="submit" className="botao botao-principal botao-p" disabled={!editando.trim()}>
                Salvar
              </button>
            </span>
          </form>
        ) : (
          temBolha && (
            <div className="bolha">
              {m.texto.trim() && <Texto texto={m.texto} nomes={primeiro ? [primeiro] : []} />}
              {dentro}
            </div>
          )
        )}
        {fora}
        {passos.map((p, i) =>
          p.tipo === 'passos' ? <CartaoPassos key={`p${i}`} itens={p.itens} aberto={comoFizAberto} /> : null,
        )}
        {m.reacoes?.length ? (
          <div className="msg-reacoes">
            {m.reacoes.map((r) => {
              const minhaReacao = r.quem.some((q) => q.tipo === 'pessoa' && q.id === eu)
              return (
                <button
                  key={r.emoji}
                  type="button"
                  className="msg-reacao"
                  aria-pressed={minhaReacao}
                  title={`${r.quem.map(nomeDe).join(', ')} ${r.quem.length === 1 ? 'reagiu' : 'reagiram'} ${r.emoji}`}
                  onClick={() => reage(r.emoji)}
                >
                  <span aria-hidden="true">{r.emoji}</span> {r.quem.length}
                </button>
              )
            })}
          </div>
        ) : null}
        {paleta && (
          <fieldset className="msg-paleta">
            <legend className="so-leitor">Reagir</legend>
            {EMOJIS_DE_REACAO.map((e) => (
              <button key={e} type="button" aria-label={`Reagir ${e}`} onClick={() => reage(e)}>
                {e}
              </button>
            ))}
          </fieldset>
        )}
        {abreThread && m.respostas ? (
          <button type="button" className="msg-respostas" onClick={() => abreThread(m.id)}>
            <Icone nome="conversa" tamanho={13} /> {m.respostas}{' '}
            {m.respostas === 1 ? 'resposta' : 'respostas'}
          </button>
        ) : null}
      </div>
      <div className="msg-acoes">
        <time className="msg-hora" dateTime={new Date(m.criadoEm).toISOString()}>
          {hora(m.criadoEm)}
        </time>
        <button
          type="button"
          aria-label="Reagir"
          title="Reagir"
          aria-expanded={paleta}
          onClick={() => setPaleta((v) => !v)}
        >
          <Icone nome={paleta ? 'x' : 'estrela'} tamanho={14} />
        </button>
        {m.texto.trim() && (
          <button
            type="button"
            aria-label="Copiar"
            title={copiado ? 'Copiado' : 'Copiar'}
            onClick={() => {
              navigator.clipboard?.writeText(m.texto).then(() => {
                setCopiado(true)
                setTimeout(() => setCopiado(false), 1200)
              })
            }}
          >
            <Icone nome={copiado ? 'ok' : 'copiar'} tamanho={14} />
          </button>
        )}
        {link && (
          <button
            type="button"
            aria-label="Copiar link da mensagem"
            title={linkCopiado ? 'Link copiado' : 'Copiar link da mensagem'}
            onClick={() => {
              navigator.clipboard?.writeText(link).then(() => {
                setLinkCopiado(true)
                setTimeout(() => setLinkCopiado(false), 1200)
              })
            }}
          >
            <Icone nome={linkCopiado ? 'ok' : 'link'} tamanho={14} />
          </button>
        )}
        {abreThread && (
          <button
            type="button"
            aria-label="Responder em thread"
            title="Responder em thread"
            onClick={() => abreThread(m.id)}
          >
            <Icone nome="conversa" tamanho={14} />
          </button>
        )}
        {minha && edita && editando === null && (
          <button
            type="button"
            aria-label="Editar"
            title="Editar"
            onClick={() => {
              setEditando(m.texto)
              aoEditar?.()
            }}
          >
            <Icone nome="lapis" tamanho={14} />
          </button>
        )}
        {minha && viraRegra && m.texto.trim() && (
          <button
            type="button"
            aria-label="Virar regra do projeto"
            title="Virar regra do projeto: o agente transforma esta correção numa checagem que roda sempre"
            onClick={() => viraRegra(m.texto)}
          >
            <Icone nome="escudo" tamanho={14} />
          </button>
        )}
        {refaz && (
          <button type="button" aria-label="Refazer a resposta" title="Refazer a resposta" onClick={refaz}>
            <Icone nome="reiniciar" tamanho={14} />
          </button>
        )}
      </div>
    </article>
  )
}

export function PrecisaDeVoce({ aprovacoes }: { aprovacoes: Aprovacao[] }) {
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const [aberto, setAberto] = useState(true)
  const [ocupado, setOcupado] = useState('')
  const [erro, setErro] = useState('')
  const painel = useEstado((e) => e.painel)
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  useLembraPendentes(aprovacoes, lembraPendente)
  if (!aprovacoes.length) return null
  const primeira = aprovacoes[0] as Aprovacao
  const decido = (ap: Aprovacao) => {
    const ag = agentes.find((x) => x.id === ap.agenteId)
    return !painel || !ag || aprovo(painel, eu, ag)
  }
  const quemDecide = (ap: Aprovacao) => {
    const ag = agentes.find((x) => x.id === ap.agenteId)
    const id = ag && painel ? cuidaDe(painel, ag) : null
    return (id && painel?.membros.find((m) => m.id === id)?.nome) || 'quem cuida dele'
  }
  const a = agentes.find((x) => x.id === primeira.agenteId)
  const decide = async (ap: Aprovacao, d: 'aprovada' | 'recusada', sempre = false, como?: ComoAprovou) => {
    setOcupado(ap.id)
    setErro('')
    try {
      await api.decide(ws, ap.id, d, sempre, como, ap.versao)
    } catch (e) {
      setErro(erroDaDecisao(e, () => recarrega().catch(() => {})))
    } finally {
      setOcupado('')
    }
  }
  return (
    <section className="pilha-cartao precisa" aria-label="Precisa de você">
      <button
        type="button"
        className="pilha-topo"
        aria-expanded={aberto}
        onClick={() => setAberto((v) => !v)}
      >
        <span className="ponto-atencao" />
        <strong>
          {a?.nome ?? 'Um agente'} precisa de você
          {aprovacoes.length > 1 ? ` · ${aprovacoes.length} pedidos` : ''}
        </strong>
        <span className="espaco" />
        <Icone nome={aberto ? 'baixo' : 'cima'} tamanho={14} />
      </button>
      {aberto &&
        aprovacoes.map((ap) => (
          <div key={ap.id} className="pedido-aberto">
            <div className="linha">
              <strong className="pedido-aberto-titulo">{ap.titulo}</strong>
              <span className="espaco" />
              <span className={`selo-espera ${ap.risco === 'alto' ? 'risco' : ''}`}>
                <span className="girando pequeno" />{' '}
                {ap.risco === 'alto' ? 'Ação de risco' : 'Esperando você'}
              </span>
            </div>
            {!decido(ap) ? (
              <p className="discreto pequeno pedido-de-outro">
                <Icone nome="cadeado" tamanho={12} /> Quem decide é {quemDecide(ap)}. Você vê o pedido, mas
                não aprova.
              </p>
            ) : ap.ferramenta === 'cofre_pedir' ? (
              <FormSegredo aprovacao={ap} />
            ) : ap.ferramenta === 'perguntar' ? (
              <FormPergunta aprovacao={ap} />
            ) : ap.ferramenta === 'pedir_ajuda_na_tela' ? (
              <FormAjudaTela aprovacao={ap} />
            ) : (
              <>
                {ap.resumo && <pre className="pedido-aberto-resumo">{ap.resumo}</pre>}
                {ap.motivo && (
                  <p className="pedido-motivo">
                    <Icone nome="escudo" tamanho={12} /> {ap.motivo}
                  </p>
                )}
                <div className="linha pedido-aberto-acoes">
                  <BotaoAprovar
                    tipo="claro"
                    pequeno
                    irreversivel={ap.irreversivel}
                    disabled={ocupado === ap.id}
                    onAprova={(como) => decide(ap, 'aprovada', false, como)}
                  />
                  <button
                    type="button"
                    className="botao botao-fantasma botao-p"
                    disabled={ocupado === ap.id}
                    onClick={() => decide(ap, 'recusada')}
                  >
                    Recusar
                  </button>
                  <span className="espaco" />
                  {ap.liberavel && !ap.irreversivel && (
                    <button
                      type="button"
                      className="link-botao pequeno discreto"
                      disabled={ocupado === ap.id}
                      title="Esta ferramenta não pede mais aprovação para este agente"
                      onClick={() => decide(ap, 'aprovada', true)}
                    >
                      Sempre permitir
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        ))}
      {erro && (
        <p className="erro-texto pequeno pedido-erro" role="alert">
          <Icone nome="falhou" tamanho={13} /> {erro}
        </p>
      )}
    </section>
  )
}

function AnexoNaMensagem({ anexo }: { anexo: Extract<Parte, { tipo: 'anexo' }> }) {
  const ws = useEstado((e) => e.ws) as string
  const url = api.urlAnexo(ws, anexo.id)
  if (anexo.mime.startsWith('audio/'))
    return (
      <div className="anexo-audio">
        {/* biome-ignore lint/a11y/useMediaCaption: mensagem de voz; o texto da mensagem é a transcrição */}
        <audio controls preload="metadata" src={url} />
        <span className="discreto pequeno">
          {anexo.voz
            ? `Mensagem de voz · ${relogio(anexo.voz.duracaoMs)}${anexo.voz.transcrita ? '' : ' · sem transcrição'}`
            : anexo.nome}
        </span>
      </div>
    )
  if (/^image\/(png|jpeg|webp|gif)$/.test(anexo.mime))
    return (
      <a className="anexo-imagem" href={url} target="_blank" rel="noreferrer" title={anexo.nome}>
        <img src={url} alt={anexo.nome} loading="lazy" />
      </a>
    )
  return (
    <a className="anexo-arquivo" href={url} download={anexo.nome}>
      <Icone nome="arquivo" tamanho={18} />
      <span className="anexo-nome">{anexo.nome}</span>
      <span className="discreto">{tamanhoLegivel(anexo.tamanho)}</span>
    </a>
  )
}

export const LIMITE_ANEXO = 10 * 1024 * 1024 - 64 * 1024
