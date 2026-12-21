import { type Aprovacao, contaEnquete, type Parte } from '@broto/tipos'
import { type CSSProperties, useState } from 'react'
import { api, erroDaDecisao } from '../cliente/api'
import { vai } from '../cliente/rota'
import { useEstado } from '../cliente/store'
import { BotaoAprovar, type ComoAprovou } from '../primitivas/BotaoAprovar'
import { Botao, Etiqueta, hora } from '../primitivas/base'
import { faltaPara } from '../primitivas/faltaPara'
import { Icone } from '../primitivas/Icone'
import { Texto } from '../primitivas/Texto'
import { FormAjudaTela } from './AjudaNaTela'
import { DesfazerMudanca } from './Gestao'
import { useT } from './i18n'
import { atualiza, RISCO } from './pecas'

export function FormSegredo({ aprovacao, compacto }: { aprovacao: Aprovacao; compacto?: boolean }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const args = aprovacao.argumentos as { tipo?: string; nome?: string; site?: string; motivo?: string }
  const login = args.tipo === 'login'
  const [usuario, setUsuario] = useState('')
  const [valor, setValor] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const guarda = async () => {
    if (!valor) return
    setOcupado(true)
    setErro('')
    try {
      await api.guardaSegredo(ws, aprovacao.id, valor, login ? usuario : undefined, aprovacao.versao)
      setValor('')
    } catch (e) {
      setErro(erroDaDecisao(e, atualiza, (e as Error).message))
    } finally {
      setOcupado(false)
    }
  }
  const recusa = async () => {
    setOcupado(true)
    await api
      .decide(ws, aprovacao.id, 'recusada', false, undefined, aprovacao.versao)
      .catch((e) => setErro(erroDaDecisao(e, atualiza, (e as Error).message)))
    setOcupado(false)
  }
  return (
    <form
      className={`form-segredo ${compacto ? 'compacto' : ''}`}
      onSubmit={(e) => {
        e.preventDefault()
        guarda()
      }}
    >
      {!compacto && (
        <p className="discreto pequeno">
          <Icone nome="cadeado" tamanho={12} /> {login ? t('common.cards.login') : t('common.cards.key')}{' '}
          <code>{args.nome}</code>
          {args.site ? ` · ${args.site}` : ''}
          {args.motivo ? ` · ${args.motivo}` : ''}
        </p>
      )}
      <div className="linha form-segredo-campos">
        {login && (
          <input
            className="campo"
            placeholder={t('common.cards.userPlaceholder')}
            autoComplete="off"
            value={usuario}
            onChange={(e) => setUsuario(e.target.value)}
            aria-label={t('common.cards.user')}
          />
        )}
        <input
          className="campo"
          type="password"
          placeholder={login ? t('common.cards.passwordPlaceholder') : t('common.cards.keyPlaceholder')}
          autoComplete="new-password"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          aria-label={login ? t('common.cards.password') : t('common.cards.keyValue')}
        />
      </div>
      <div className="linha">
        <span className="discreto pequeno">{t('common.cards.vaultNote')}</span>
        <span className="espaco" />
        <Botao pequeno tipo="fantasma" disabled={ocupado} onClick={recusa}>
          {t('common.governance.refuse')}
        </Botao>
        <Botao pequeno tipo="principal" icone="cadeado" disabled={ocupado || !valor} type="submit">
          {t('common.cards.saveToVault')}
        </Botao>
      </div>
      {erro && <p className="erro-texto">{erro}</p>}
    </form>
  )
}

export function CartaoEnquete({
  mensagemId,
  parte,
}: {
  mensagemId: string
  parte: Extract<Parte, { tipo: 'enquete' }>
}) {
  const { t, plural } = useT()
  const ws = useEstado((e) => e.ws) as string
  const membros = useEstado((e) => e.painel?.membros) ?? []
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const aberta = !parte.fechada && parte.fechaEm > Date.now()
  const { porOpcao, votantes } = contaEnquete(parte)
  const meus = parte.votos[eu] ?? []
  const maior = Math.max(1, ...porOpcao.map((x) => x.length))
  const nome = (id: string) =>
    id === eu ? t('common.team.you') : (membros.find((p) => p.id === id)?.nome ?? t('common.cards.someone'))
  const vota = async (i: number) => {
    if (!aberta || ocupado) return
    const marcado = meus.includes(i)
    const novos = parte.multipla ? (marcado ? meus.filter((x) => x !== i) : [...meus, i]) : marcado ? [] : [i]
    setOcupado(true)
    setErro('')
    try {
      await api.vota(ws, mensagemId, novos)
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }
  return (
    <fieldset className={`cartao-enquete ${aberta ? '' : 'fechada'}`}>
      <legend className="escolhas-pergunta">{parte.pergunta}</legend>
      <div className="enquete-opcoes">
        {parte.opcoes.map((o, i) => {
          const quem = porOpcao[i] ?? []
          const marcada = meus.includes(i)
          const venceu = !aberta && quem.length === maior && quem.length > 0
          return (
            <button
              key={o}
              type="button"
              className={`enquete-opcao ${marcada ? 'marcada' : ''} ${venceu ? 'venceu' : ''}`}
              disabled={!aberta || ocupado}
              aria-pressed={marcada}
              title={quem.length ? quem.map(nome).join(', ') : t('common.cards.noVotes')}
              onClick={() => vota(i)}
              style={{ '--parte': `${(quem.length / maior) * 100}%` } as CSSProperties}
            >
              <span className="enquete-barra" aria-hidden="true" />
              <span className="enquete-marca" aria-hidden="true">
                {marcada && <Icone nome="ok" tamanho={12} />}
              </span>
              <span className="enquete-texto">{o}</span>
              <span className="enquete-conta">{quem.length}</span>
            </button>
          )
        })}
      </div>
      <p className="escolhas-rodape">
        {plural('common.cards.votes', votantes)}
        {parte.multipla ? ` · ${t('common.cards.multiple')}` : ''} ·{' '}
        {aberta
          ? t('common.inboxAction.closesIn', { time: faltaPara(parte.fechaEm) })
          : t('common.cards.closed')}
      </p>
      {erro && <p className="erro-texto">{erro}</p>}
    </fieldset>
  )
}

export function CartaoEscolhas({
  mensagemId,
  parte,
}: {
  mensagemId: string
  parte: Extract<Parte, { tipo: 'escolhas' }>
}) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const membros = useEstado((e) => e.painel?.membros) ?? []
  const eu = useEstado((e) => e.conta?.pessoa?.id)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const r = parte.resposta
  const escolhe = async (i: number) => {
    if (r || ocupado) return
    setOcupado(true)
    setErro('')
    try {
      await api.escolhe(ws, mensagemId, i)
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }
  const quem = r
    ? r.pessoaId === eu
      ? t('common.team.you')
      : (membros.find((p) => p.id === r.pessoaId)?.nome ?? t('common.cards.someone'))
    : ''
  return (
    <fieldset
      className={`cartao-escolhas ${r ? 'respondido' : ''}`}
      onKeyDown={(e) => {
        const n = Number(e.key)
        if (!r && n >= 1 && n <= parte.opcoes.length && !e.metaKey && !e.ctrlKey && !e.altKey) {
          e.preventDefault()
          escolhe(n - 1)
        }
      }}
    >
      <legend className="escolhas-pergunta">{parte.pergunta}</legend>
      <div className="escolhas-opcoes">
        {parte.opcoes.map((o, i) => {
          const marcada = r?.opcao === i
          return (
            <button
              key={o}
              type="button"
              className={`escolha ${marcada ? 'marcada' : ''}`}
              disabled={Boolean(r) || ocupado}
              aria-pressed={r ? marcada : undefined}
              onClick={() => escolhe(i)}
            >
              <span className="escolha-numero" aria-hidden="true">
                {marcada ? <Icone nome="ok" tamanho={12} /> : i + 1}
              </span>
              <span>{o}</span>
            </button>
          )
        })}
      </div>
      {r ? (
        <p className="escolhas-rodape">
          {t('common.cards.answeredBy', { who: quem })} · {hora(r.em)}
        </p>
      ) : (
        <p className="escolhas-rodape">
          {ocupado ? t('common.cards.sending') : t('common.cards.tapOrPress', { n: parte.opcoes.length })}
        </p>
      )}
      {erro && <p className="erro-texto">{erro}</p>}
    </fieldset>
  )
}

export function FormPergunta({ aprovacao }: { aprovacao: Aprovacao }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const args = aprovacao.argumentos as { opcoes?: unknown; outra?: unknown }
  const opcoes = Array.isArray(args.opcoes) ? args.opcoes.map(String).slice(0, 5) : []
  const livre = args.outra !== false
  const [texto, setTexto] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const responde = async (r: string) => {
    if (!r.trim()) return
    setOcupado(true)
    setErro('')
    try {
      await api.responde(ws, aprovacao.id, r.trim(), aprovacao.versao)
    } catch (e) {
      setErro(erroDaDecisao(e, atualiza, (e as Error).message))
    } finally {
      setOcupado(false)
    }
  }
  const pula = async () => {
    setOcupado(true)
    await api
      .decide(ws, aprovacao.id, 'recusada', false, undefined, aprovacao.versao)
      .catch((e) => setErro(erroDaDecisao(e, atualiza, (e as Error).message)))
    setOcupado(false)
  }
  return (
    <form
      className="form-pergunta"
      onSubmit={(e) => {
        e.preventDefault()
        responde(texto)
      }}
    >
      <div className="opcoes-pergunta">
        {opcoes.map((o) => (
          <Botao key={o} pequeno disabled={ocupado} onClick={() => responde(o)}>
            {o}
          </Botao>
        ))}
      </div>
      <div className="linha">
        {livre && (
          <input
            className="campo"
            placeholder={t('common.cards.otherPlaceholder')}
            aria-label={t('common.cards.otherAnswer')}
            value={texto}
            maxLength={2000}
            onChange={(e) => setTexto(e.target.value)}
          />
        )}
        {livre && texto.trim() && (
          <Botao pequeno tipo="principal" type="submit" disabled={ocupado}>
            {t('common.cards.answer')}
          </Botao>
        )}
        <span className="espaco" />
        <Botao pequeno tipo="fantasma" disabled={ocupado} onClick={pula}>
          {t('common.cards.skip')}
        </Botao>
      </div>
      {erro && <p className="erro-texto">{erro}</p>}
    </form>
  )
}

export function CartaoFala({ parte }: { parte: Extract<Parte, { tipo: 'fala' }> }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  return (
    <button type="button" className="cartao-fala" onClick={() => vai(`/w/${ws}/c/${parte.conversaId}`)}>
      <Icone nome="conversa" tamanho={14} />
      <span>
        {parte.onde.startsWith('#') ? t('common.cards.spokeIn') : t('common.cards.spokeWith')}{' '}
        <strong>{parte.onde}</strong>
      </span>
      <Icone nome="direita" tamanho={14} />
    </button>
  )
}

const FORMULARIO_PROPRIO = new Set(['cofre_pedir', 'perguntar', 'pedir_ajuda_na_tela'])

export function CartaoAprovacao({
  aprovacao,
  compacto,
  abrir,
}: {
  aprovacao: Aprovacao
  compacto?: boolean
  abrir?: (() => void) | undefined
}) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agente = useEstado((e) => e.painel?.agentes.find((a) => a.id === aprovacao.agenteId))
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const decide = async (d: 'aprovada' | 'recusada', sempre = false, como?: ComoAprovou, trabalho = false) => {
    setOcupado(true)
    setErro('')
    try {
      await api.decide(ws, aprovacao.id, d, sempre, como, aprovacao.versao, trabalho)
    } catch (e) {
      setErro(erroDaDecisao(e, atualiza, (e as Error).message))
    } finally {
      setOcupado(false)
    }
  }
  const decidida = aprovacao.estado !== 'pendente'
  return (
    <div className={`cartao-aprovacao ${decidida ? 'decidida' : ''} ${compacto ? 'compacto' : ''}`}>
      <div className="linha">
        {decidida ? (
          <Etiqueta
            papel={aprovacao.estado === 'aprovada' ? 'pronto' : 'erro'}
            icone={aprovacao.estado === 'aprovada' ? 'ok' : 'x'}
          >
            {aprovacao.ferramenta === 'perguntar'
              ? aprovacao.estado === 'aprovada'
                ? t('common.cards.answered')
                : t('common.cards.noAnswer')
              : aprovacao.ferramenta === 'pedir_ajuda_na_tela'
                ? aprovacao.estado === 'aprovada'
                  ? t('common.cards.done')
                  : t('common.cards.couldnt')
                : aprovacao.estado === 'aprovada'
                  ? t('common.cards.approved')
                  : t('common.cards.refused')}
          </Etiqueta>
        ) : aprovacao.ferramenta === 'perguntar' ? (
          <Etiqueta papel="ia">{t('common.cards.question')}</Etiqueta>
        ) : aprovacao.ferramenta === 'pedir_ajuda_na_tela' ? (
          <Etiqueta papel="ia" icone="computador">
            {t('common.cards.needsScreen')}
          </Etiqueta>
        ) : (
          <Etiqueta papel="risco" icone="cadeado">
            {RISCO[aprovacao.risco]}
          </Etiqueta>
        )}
        <span className="discreto">
          {agente?.nome ?? t('common.cards.agent')} · {hora(aprovacao.criadoEm)}
        </span>
        {abrir && (
          <>
            <span className="espaco" />
            <button type="button" className="link-botao pequeno" onClick={abrir}>
              {t('common.cards.seeInChat')}
            </button>
          </>
        )}
      </div>
      <p className="aprovacao-titulo">
        <Texto texto={aprovacao.titulo} />
      </p>
      {aprovacao.resumo && <p className="aprovacao-resumo">{aprovacao.resumo}</p>}
      {aprovacao.motivo && (
        <p className="pedido-motivo">
          <Icone nome="escudo" tamanho={12} /> {t('common.cards.because', { reason: aprovacao.motivo })}
        </p>
      )}
      {!decidida && aprovacao.ferramenta === 'cofre_pedir' && <FormSegredo aprovacao={aprovacao} />}
      {!decidida && aprovacao.ferramenta === 'perguntar' && <FormPergunta aprovacao={aprovacao} />}
      {!decidida && aprovacao.ferramenta === 'pedir_ajuda_na_tela' && <FormAjudaTela aprovacao={aprovacao} />}
      {decidida && aprovacao.resposta && aprovacao.resposta !== 'feito' && (
        <p className="aprovacao-resumo">
          {t('common.cards.answerLabel')} <strong>{aprovacao.resposta}</strong>
        </p>
      )}
      {!decidida && !FORMULARIO_PROPRIO.has(aprovacao.ferramenta) && (
        <div className="linha">
          <BotaoAprovar
            pequeno
            irreversivel={aprovacao.irreversivel}
            disabled={ocupado}
            onAprova={(como) => decide('aprovada', false, como)}
          />
          <Botao pequeno disabled={ocupado} onClick={() => decide('recusada')}>
            {t('common.governance.refuse')}
          </Botao>
          <span className="espaco" />
          {aprovacao.liberavel && !aprovacao.irreversivel && (
            <Botao
              tipo="fantasma"
              pequeno
              disabled={ocupado}
              onClick={() => decide('aprovada', false, undefined, true)}
              title={t('common.cards.approveRestHint')}
            >
              {t('common.cards.approveRest')}
            </Botao>
          )}
          {aprovacao.liberavel && !aprovacao.irreversivel && (
            <Botao
              tipo="fantasma"
              pequeno
              disabled={ocupado}
              onClick={() => decide('aprovada', true)}
              title={t('common.cards.alwaysHint')}
            >
              {t('common.cards.always')}
            </Botao>
          )}
        </div>
      )}
      {erro && <p className="erro-texto">{erro}</p>}
    </div>
  )
}

export function CartaoEntrega({ parte }: { parte: Extract<Parte, { tipo: 'entrega' }> }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  return (
    <div className="cartao-entrega">
      <span className="entrega-icone">
        <Icone nome="arquivo" tamanho={20} />
      </span>
      <span className="entrega-textos">
        <span className="entrega-tipo">{parte.formato.toUpperCase()}</span>
        <span className="entrega-titulo">{parte.titulo}</span>
        {parte.resumo && <span className="entrega-resumo">{parte.resumo}</span>}
      </span>
      <a
        className="botao botao-secundario botao-p"
        href={api.urlEntrega(ws, parte.entregaId)}
        target="_blank"
        rel="noreferrer"
      >
        {t('common.cards.open')}
      </a>
    </div>
  )
}

export function CartaoMemoria({ parte }: { parte: Extract<Parte, { tipo: 'memoria' }> }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const [esquecida, setEsquecida] = useState(false)
  return (
    <div className={`cartao-memoria ${esquecida ? 'esquecida' : ''}`}>
      <Icone nome="memoria" tamanho={15} />
      <span className="item-textos">
        <span className="memoria-rotulo">
          {esquecida ? t('common.cards.forgot') : t('common.cards.remembered')}
        </span>
        <span>{parte.texto}</span>
      </span>
      {!esquecida && (
        <button
          type="button"
          className="link-botao pequeno"
          onClick={async () => {
            await api.apagaMemoria(ws, parte.memoriaId).catch(() => {})
            setEsquecida(true)
          }}
        >
          {t('common.cards.forget')}
        </button>
      )}
    </div>
  )
}

export function CartaoPagina({ parte }: { parte: Extract<Parte, { tipo: 'pagina' }> }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  return (
    <button
      type="button"
      className="cartao-pagina"
      onClick={() => vai(`/w/${ws}/biblioteca/wiki/${parte.paginaId}`)}
    >
      <Icone nome="biblioteca" tamanho={15} />
      <span className="item-textos">
        <span className="memoria-rotulo">
          {parte.nova ? t('common.cards.newNote') : t('common.cards.updatedBrain')}
        </span>
        <span>{parte.titulo}</span>
      </span>
      <Icone nome="direita" tamanho={14} />
    </button>
  )
}

export function CartaoMudanca({ parte }: { parte: Extract<Parte, { tipo: 'mudanca' }> }) {
  const { t } = useT()
  const [desfeita, setDesfeita] = useState(Boolean(parte.desfeita))
  return (
    <div className={`cartao-mudanca ${desfeita ? 'desfeita' : ''}`}>
      <span className="mudanca-titulo">
        {desfeita
          ? t('common.cards.undone')
          : parte.acao === 'apagar'
            ? t('common.cards.removed')
            : parte.acao === 'criar' ||
                (!parte.acao && (parte.titulo.startsWith('agente ') || parte.titulo.startsWith('rotina ')))
              ? t('common.cards.created')
              : t('common.cards.changed')}
        : {parte.titulo}
      </span>
      <span className="mudanca-linha antes">
        <span>{t('common.cards.before')}</span>
        <code>{parte.antes}</code>
      </span>
      <span className="mudanca-linha depois">
        <span>{t('common.cards.after')}</span>
        <code>{parte.depois}</code>
      </span>
      {parte.motivo && <span className="mudanca-motivo">{parte.motivo}</span>}
      {!desfeita && <DesfazerMudanca parte={parte} aoDesfazer={() => setDesfeita(true)} />}
    </div>
  )
}
