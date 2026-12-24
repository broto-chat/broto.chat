import type { Approval, InboxItem, Message } from '@broto/types'
import { useRef, useState } from 'react'
import { api } from '../../cliente/api'
import { useEstado } from '../../cliente/store'
import { FormQuestion } from '../../comum/Cards'
import { DictateButton } from '../../comum/DictateButton'
import { useT } from '../../comum/i18n'
import { ProposalCard } from '../../comum/Management'
import { InboxAction } from '../../comum/OtherPlaceQuestions'
import { FormScreenHelp } from '../../comum/ScreenHelp'
import { Texto } from '../../comum/TextBlock'
import { useCarrega } from '../../ganchos/carga'
import { useQuandoMuda } from '../../ganchos/quandoMuda'
import { Broto } from '../../primitivas/Broto'
import { iniciais } from '../../primitivas/base'
import { Icone } from '../../primitivas/Icone'
import { Aprovar } from './Caixa'
import type { ItemAgrupado } from './caixaAgrupa'
import { aprovacaoDe, frase } from './itens'
import { ha } from './tempo'

export function Previa({
  item,
  selecionando,
  abre,
  arquiva,
}: {
  item: ItemAgrupado
  selecionando: boolean
  abre: () => void
  arquiva: () => void
}) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const aprovacoes = useEstado((e) => e.painel?.aprovacoes) ?? []
  const ag = agentes.find((a) => a.id === item.agenteId)
  const a = item.alvo
  const ap = aprovacaoDe(item, aprovacoes)
  const conversaId = a.tela === 'conversa' ? a.conversaId : (ap?.conversaId ?? null)
  const threadId = a.tela === 'conversa' ? (a.threadId ?? null) : null
  const rotuloAbrir =
    a.tela === 'conversa' || a.tela === 'aprovar'
      ? t('inbox.preview.seeInChat')
      : a.tela === 'tarefa'
        ? t('inbox.preview.openTask')
        : a.tela === 'entrega'
          ? t('inbox.preview.openFile')
          : t('inbox.preview.openPage')
  return (
    <section className="cxa-previa" aria-label={t('inbox.preview.label')}>
      <header className="cxa-previa-topo">
        {ag ? (
          <Broto cor={ag.cor} estado={ag.estado} expressao={ag.expressao} agenteId={ag.id} tamanho={44} />
        ) : (
          <span className="avatar-pessoa">{iniciais(item.autor)}</span>
        )}
        <div className="cxa-previa-quem">
          <strong>
            {item.autor}
            {ag?.funcao && <span> · {ag.funcao}</span>}
          </strong>
          <span className={item.pendente ? 'pede' : ''}>
            {frase(item, ap)} · {ha(item.em)}
          </span>
        </div>
        {!item.pendente && (
          <button type="button" className="cxa-botao fantasma" onClick={arquiva}>
            {t('inbox.archive')}
          </button>
        )}
        <button type="button" className="cxa-botao contorno" onClick={abre}>
          {item.semConta ? t('inbox.connectAi') : rotuloAbrir}
          <Icone nome="seta" tamanho={14} />
        </button>
      </header>
      {item.tipo === 'proposta' ? (
        <ProposalCard id={item.chave.slice(3)} />
      ) : (
        <div className={`cxa-cartao ${item.pendente ? 'pede' : ''}`}>
          <h2>{item.titulo}</h2>
          {ap ? (
            <>
              {ap.resumo && <pre className="cxa-codigo">{ap.resumo}</pre>}
              {ap.motivo && (
                <div className="cxa-motivo">
                  <span>
                    {t('inbox.preview.why', { nome: item.autor })}
                    <span className={`cxa-risco ${ap.risco}`}>{t(`inbox.risk.${ap.risco}`)}</span>
                  </span>
                  <p>{ap.motivo}</p>
                </div>
              )}
              {ap.ferramenta === 'perguntar' ? (
                <FormQuestion aprovacao={ap} />
              ) : ap.ferramenta === 'pedir_ajuda_na_tela' ? (
                <FormScreenHelp aprovacao={ap} />
              ) : (
                <Decision request={ap} />
              )}
            </>
          ) : (
            <>
              {item.texto && item.texto !== item.titulo && (
                <div className="cxa-corpo-texto">
                  <Texto texto={item.texto} />
                </div>
              )}
              {item.acao && <InboxAction acao={item.acao} />}
              {a.tela === 'entrega' && (
                <a
                  className="cxa-botao contorno cxa-arquivo"
                  href={api.urlEntrega(ws, a.entregaId)}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Icone nome="arquivo" tamanho={15} /> {t('inbox.preview.viewFile')}
                </a>
              )}
            </>
          )}
        </div>
      )}
      {conversaId && <DeOndeVeio conversaId={conversaId} threadId={threadId} item={item} />}
      <div className="cxa-previa-pe">
        {conversaId && (
          <Responder
            key={item.chave}
            conversaId={conversaId}
            threadId={threadId}
            nome={ag?.nome ?? item.autor}
          />
        )}
        <p className="cxa-teclas">
          {selecionando ? <span>{t('inbox.keys.select')}</span> : null}
          {ap ? (
            <>
              <span>{t('inbox.keys.approve')}</span>
              <span>{t('inbox.keys.decline')}</span>
            </>
          ) : null}
          <span>{t('inbox.keys.move')}</span>
          <span>{t('inbox.keys.archive')}</span>
          <span>{t('inbox.keys.open')}</span>
        </p>
      </div>
    </section>
  )
}

export function Decision({ request }: { request: Pick<Approval, 'id'> }) {
  return <Aprovar key={request.id} id={request.id} teclado sempre />
}

function DeOndeVeio({
  conversaId,
  threadId,
  item,
}: {
  conversaId: string
  threadId: string | null
  item: InboxItem
}) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const [achadas, setAchadas] = useState<{ chave: string; mensagens: Message[] } | null>(null)
  useCarrega(
    (vivo) =>
      api
        .mensagens(ws, conversaId, threadId ?? undefined)
        .then((todas) => {
          if (!vivo()) return
          const antes = todas.filter((m) => m.texto.trim() && m.criadoEm <= item.em)
          setAchadas({ chave: item.chave, mensagens: antes.slice(-2) })
        })
        .catch(() => {}),
    [ws, conversaId, threadId, item.chave],
  )
  if (achadas?.chave !== item.chave || !achadas.mensagens.length) return null
  return (
    <div className="cxa-origem">
      <p>{t('inbox.preview.cameFrom')}</p>
      {achadas.mensagens.map((m) => {
        const ag = m.autorTipo === 'agent' ? agentes.find((x) => x.id === m.autorId) : undefined
        return (
          <div key={m.id} className={`cxa-fala ${m.autorTipo === 'person' ? 'pessoa' : 'agente'}`}>
            {ag && (
              <span role="img" aria-label={ag.nome}>
                <Broto cor={ag.cor} estado="idle" agenteId={ag.id} tamanho={24} />
              </span>
            )}
            <div>
              <Texto texto={m.texto} />
            </div>
          </div>
        )
      })}
    </div>
  )
}

function Responder({
  conversaId,
  threadId,
  nome,
}: {
  conversaId: string
  threadId: string | null
  nome: string
}) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const [resposta, setResposta] = useState('')
  const [enviado, setEnviado] = useState(false)
  const campo = useRef<HTMLInputElement>(null)
  useQuandoMuda([conversaId, threadId], () => {
    setResposta('')
    setEnviado(false)
  })
  const responde = async () => {
    if (!resposta.trim()) return
    await api.envia(ws, conversaId, resposta.trim(), threadId).catch(() => {})
    setResposta('')
    setEnviado(true)
  }
  const dica = threadId ? t('inbox.preview.replyThread') : t('inbox.preview.replyTo', { nome })
  return (
    <>
      <form
        className="cxa-responder"
        onSubmit={(e) => {
          e.preventDefault()
          responde()
        }}
      >
        <input
          ref={campo}
          value={resposta}
          onChange={(e) => setResposta(e.target.value)}
          placeholder={dica}
          aria-label={dica}
        />
        <DictateButton ws={ws} campo={campo} texto={resposta} muda={setResposta} />
        <button
          type="submit"
          className="cxa-enviar"
          aria-label={t('inbox.preview.reply')}
          disabled={!resposta.trim()}
        >
          <Icone nome="enviar" tamanho={18} />
        </button>
      </form>
      {enviado && <output className="papel-texto-pronto pequeno">{t('inbox.preview.sent')}</output>}
    </>
  )
}
