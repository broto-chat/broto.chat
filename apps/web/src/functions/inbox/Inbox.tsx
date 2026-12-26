import type { Delivery, InboxItem, Run } from '@broto/types'
import { screenLocale } from '@broto/types'
import { useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { api, type Start as DadosDoInicio, decisionError, type RoutineDetail } from '../../client/api'
import { go } from '../../client/route'
import { reload, useAppState } from '../../client/store'
import { FormSecret } from '../../common/Cards'
import { useCompanyLogin } from '../../common/companyLogin'
import { DictateButton } from '../../common/DictateButton'
import { currentLanguage, useT } from '../../common/i18n'
import { IN_INBOX } from '../../common/inboxCount'
import { useMedia } from '../../hooks/dom'
import { useEvent } from '../../hooks/event'
import { useLoad } from '../../hooks/load'
import { usePreference } from '../../hooks/preference'
import { useWhenChange } from '../../hooks/whenChange'
import { ApproveButton, type HowApproved } from '../../primitives/ApproveButton'
import { Broto } from '../../primitives/Broto'
import { baseHour, duration, initial } from '../../primitives/base'
import { Choice } from '../../primitives/Choice'
import { Icon } from '../../primitives/Icon'
import { Menu } from '../../primitives/Menu'
import { agentOptions } from '../../primitives/options'
import { askPlaceholderKey } from './askPlaceholder'
import { FirstUsage } from './FirstUsage'
import { type GroupedItem, groupFailures } from './inboxGroup'
import { approvalOf, phrase, typing, useInbox } from './items'
import { NeedsTitle } from './NeedsTitle'
import { SEEN_NOW, seenNow } from './now'
import { Petals } from './Petals'
import { createShortcut } from './shortcut'
import { has, timeShort } from './teamPackage'
import { usePendingAccount } from './usePendingAccount'
import { useProblemPermissions } from './usePermissions'

const DAY = 86_400_000

export function InboxStart() {
  const { t, plural } = useT()
  const { ws, caixa, aprovacoes, abre } = useInbox()
  const account = useAppState((e) => e.conta)
  const panel = useAppState((e) => e.painel)
  const runs = useAppState((e) => e.execucoes)
  const [data, setData] = useState<DadosDoInicio | null>(null)
  const [outside, setOutside] = useState(0)

  useLoad(
    (alive) =>
      api
        .inicio(ws)
        .then((d) => alive() && setData(d))
        .catch(() => {}),
    [ws, caixa],
  )
  useLoad(
    (alive) => {
      let device = ''
      try {
        device = localStorage.getItem('broto:dispositivo') ?? ''
      } catch {}
      if (!device) return
      return api
        .resumo(ws, device)
        .then((r) => alive() && r.mostrar && setOutside(r.fora))
        .catch(() => {})
    },
    [ws],
  )

  const [firstUsage, setFirstUsage] = usePreference<'novo' | 'aberto' | 'fechado'>(
    `primeiro-uso:${ws}`,
    'novo',
  )
  const ai = Boolean(panel?.agentes.some((a) => a.provedor !== 'demo'))
  const pendingAccount = usePendingAccount(ws, !ai && Boolean(panel?.permissoes.includes('chaves.ia')))
  const pronto = {
    ia: ai,
    pendente: pendingAccount,
    agente: (panel?.agentes.length ?? 0) > 1,
  }
  const withoutTeam = Boolean(panel?.permissoes.includes('chaves.ia')) && !pronto.ia && !pronto.agente
  useLoad(() => {
    if (firstUsage === 'novo' && withoutTeam) setFirstUsage('aberto')
  }, [firstUsage, withoutTeam])

  const { accounts, apps } = useProblemPermissions()
  const { data: companyLogin } = useCompanyLogin(ws)
  const reconnect = companyLogin?.available === true && companyLogin.state === 'again'

  const items = useMemo(
    () => groupFailures((caixa?.itens ?? []).filter(IN_INBOX), { accounts, apps }),
    [caixa, accounts, apps],
  )
  if (!caixa) return <div className="pagina carregando" />

  const request = items.filter((i) => i.pendente)
  const waiting = request.length + (reconnect ? 1 : 0)
  const withoutAccount = items.find((i) => i.erro?.codigo === 'sem_conta')
  const today = new Date().setHours(0, 0, 0, 0)
  const since = outside >= 3_600_000 ? Date.now() - outside : today
  const failureRoutines = (data?.rotinas ?? []).filter(
    (r) => r.ultimoEstado === 'failed' && (r.ultimaEm ?? 0) >= since,
  ).length
  const prontas = (data?.entregas ?? []).filter((e) => e.criadoEm >= since).length
  const parts = [
    waiting ? plural('inbox.home.waiting', waiting) : '',
    failureRoutines ? plural('inbox.home.routinesFailed', failureRoutines) : '',
    prontas ? plural('inbox.home.ready', prontas) : '',
  ].filter(Boolean)
  const hours = Math.floor(outside / 3_600_000)
  const summary = [
    hours >= 1 ? t('inbox.home.away', { n: hours }) : '',
    parts.length
      ? `${new Intl.ListFormat(screenLocale(), { type: 'conjunction' }).format(parts)}.`
      : t('inbox.allCaughtUp'),
  ]
    .filter(Boolean)
    .join(' ')
  const first = account?.pessoa?.nome.split(' ')[0]
  const h = new Date().getHours()
  const greeting =
    h < 12
      ? t('inbox.greeting.morning')
      : h < 18
        ? t('inbox.greeting.afternoon')
        : t('inbox.greeting.evening')
  const main = panel?.agentes.find((a) => a.id === panel.workspace.ajustes.principalId) ?? panel?.agentes[0]
  const active = Object.values(runs).filter((e) => e.estado === 'running' || e.estado === 'queued')

  const follow = async (step: number) => {
    if (step === 2) return go(`/w/${ws}/settings/ai`)
    if (step === 3) return go(`/w/${ws}/new`)
    if (!main) return
    setFirstUsage('fechado')
    const c = panel?.conversas.find((x) => x.agenteId === main.id) ?? (await api.conversaCom(ws, main.id))
    go(`/w/${ws}/c/${c.id}`)
  }

  return (
    <div className="pagina ini">
      {firstUsage === 'aberto' &&
        main &&
        panel &&
        createPortal(
          <FirstUsage
            workspace={panel.workspace.nome}
            mascote={{ nome: main.nome, cor: main.cor, agenteId: main.id }}
            pronto={pronto}
            segue={follow}
            depois={() => setFirstUsage('fechado')}
          />,
          document.body,
        )}
      <div className="ini-coluna">
        <div className="ini-cabeca">
          <Petals passo={56} />
          <header className="ini-saudacao">
            {main && (
              <span className="ini-mascote">
                <Broto cor={main.cor} estado="idle" agenteId={main.id} tamanho={76} seguir />
              </span>
            )}
            <div>
              <h1>
                {greeting}
                {first ? `, ${first}` : ''}
              </h1>
              <p>{summary}</p>
            </div>
          </header>
          <QuickRequest />
        </div>
        <LimitNotice />
        {withoutAccount && (
          <output className="aviso-limite perto">
            <Icon nome="aviso" tamanho={16} />
            <span>
              <strong>{withoutAccount.titulo}</strong> {withoutAccount.texto}
            </span>
            {withoutAccount.button && (
              <button type="button" className="link-botao" onClick={() => go(`/w/${ws}/settings/ai`)}>
                {withoutAccount.button.label}
              </button>
            )}
          </output>
        )}
        {waiting > 0 && (
          <NeedsFromYou itens={request} aprovacoes={aprovacoes} abre={abre} reconnect={reconnect} />
        )}
        <div className="ini-dupla">
          <WorkingNow ativas={active} />
          <Today rotinas={data?.rotinas ?? []} />
        </div>
        {(data?.entregas.length ?? 0) > 0 && <Deliveries entregas={(data as DadosDoInicio).entregas} />}
      </div>
    </div>
  )
}

function NeedsFromYou({
  itens,
  aprovacoes,
  abre,
  reconnect,
}: {
  reconnect: boolean
  itens: GroupedItem[]
  aprovacoes: ReturnType<typeof useInbox>['aprovacoes']
  abre: (i: InboxItem) => void
}) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const agents = useAppState((e) => e.painel?.agentes) ?? []
  const first = itens.find((i) => approvalOf(i, aprovacoes))
  const team = useAppState((e) => e.painel?.workspace.nome) ?? ''
  return (
    <section className="ini-secao" aria-label={t('inbox.filter.asks')}>
      <NeedsTitle
        total={itens.length + (reconnect ? 1 : 0)}
        inInbox={itens.length}
        openInbox={() => go(`/w/${ws}/inbox`)}
      />
      <ul className="ini-pede">
        {reconnect && (
          <li>
            <span className="ini-quem">
              <span className="avatar-pessoa">
                <Icon nome="cadeado" tamanho={16} />
              </span>
            </span>
            <span className="ini-textos">
              <span className="ini-item-titulo">{t('inbox.companyLogin.title')}</span>
              <span className="ini-item-sub">{t('inbox.companyLogin.text', { team })}</span>
            </span>
            <span className="ini-acoes">
              <button
                type="button"
                className="cxa-botao neutro"
                onClick={() => go(`/w/${ws}/settings/account`)}
              >
                {t('inbox.companyLogin.open')}
              </button>
            </span>
          </li>
        )}
        {itens.map((i) => {
          const agentEntry = agents.find((a) => a.id === i.agenteId)
          const approval = approvalOf(i, aprovacoes)
          const detail = i.tipo === 'pergunta' || i.tipo === 'enquete' ? i.onde : i.texto
          return (
            <li key={i.chave}>
              <span className="ini-quem">
                {agentEntry ? (
                  <Broto
                    cor={agentEntry.cor}
                    estado={agentEntry.estado}
                    expressao={agentEntry.expressao}
                    agenteId={agentEntry.id}
                    tamanho={40}
                  />
                ) : (
                  <span className="avatar-pessoa">{initial(i.autor)}</span>
                )}
              </span>
              <button type="button" className="ini-textos" onClick={() => abre(i)}>
                <span className="ini-item-titulo">{i.titulo}</span>
                <span className="ini-item-sub">
                  {[`${i.autor} ${phrase(i, approval)}`, detail, has(i.em)].filter(Boolean).join(' · ')}
                </span>
              </button>
              <span className="ini-acoes">
                {approval && approval.ferramenta !== 'ask' && approval.ferramenta !== 'ask_help_on_screen' ? (
                  <Approve id={approval.id} teclado={i === first} />
                ) : (
                  <button type="button" className="cxa-botao neutro" onClick={() => abre(i)}>
                    {i.tipo === 'proposta'
                      ? t('inbox.seeProposal')
                      : i.tipo === 'pergunta' || i.tipo === 'enquete' || approval
                        ? t('inbox.reply')
                        : t('inbox.review')}
                  </button>
                )}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export function Approve({ id, teclado, sempre }: { id: string; teclado?: boolean; sempre?: boolean }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const approval = useAppState((e) => e.painel?.aprovacoes.find((a) => a.id === id))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const decide = async (d: 'approved' | 'declined', how?: HowApproved, forever = false, rest = false) => {
    setBusy(true)
    setError('')
    try {
      await api.decide(ws, id, d, forever, how, approval?.versao, rest)
    } catch (e) {
      setError(decisionError(e, () => reload().catch(() => {})))
    } finally {
      setBusy(false)
    }
  }
  const vault = approval?.ferramenta === 'cofre_pedir'
  const [shortcut] = useState(() => createShortcut())
  const target = teclado && approval && !vault ? `${approval.id}:${approval.versao}` : null
  useWhenChange([target], () => shortcut.aim(target))
  useEvent(
    'janela',
    'keydown',
    (e) => {
      if (typing(e) || busy || !approval) return
      const decision = shortcut.decision(e, Boolean(approval.irreversivel))
      if (decision) decide(decision, decision === 'approved' ? { metodo: 'tap' } : undefined)
    },
    { ligado: target !== null },
  )
  if (approval && vault) return <FormSecret aprovacao={approval} compacto />
  const recusar = (
    <button type="button" className="cxa-botao recusar" disabled={busy} onClick={() => decide('declined')}>
      {teclado && (
        <span className="tecla" aria-hidden="true">
          R
        </span>
      )}
      {t('inbox.decline')}
    </button>
  )
  const approve = (
    <ApproveButton
      pequeno
      className="cxa-aprovar"
      atalho={teclado ? 'A' : undefined}
      irreversivel={approval?.irreversivel}
      disabled={busy}
      onAprova={(how) => decide('approved', how)}
    />
  )
  return (
    <span className="cxa-decisao">
      {sempre ? approve : recusar}
      {sempre ? recusar : approve}
      {sempre && approval?.liberavel && !approval.irreversivel && (
        <span className="cxa-sempre">
          <button
            type="button"
            className="cxa-botao fantasma"
            disabled={busy}
            title={t('inbox.preview.approveRestHint')}
            onClick={() => decide('approved', undefined, false, true)}
          >
            {t('inbox.preview.approveRest')}
          </button>
          <button
            type="button"
            className="cxa-botao fantasma"
            disabled={busy}
            title={t('inbox.preview.alwaysHint')}
            onClick={() => decide('approved', undefined, true)}
          >
            {t('inbox.preview.always')}
          </button>
        </span>
      )}
      {error && (
        <span className="erro-texto pequeno" role="alert">
          {error}
        </span>
      )}
    </span>
  )
}

function QuickRequest() {
  const wide = useMedia('(min-width: 64rem)')
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const panel = useAppState((e) => e.painel)
  const [request, setRequest] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const requestField = useRef<HTMLInputElement>(null)
  const fileField = useRef<HTMLInputElement>(null)
  const [para, setFor] = useState<string | null>(null)
  if (!panel) return null
  const agents = panel.agentes.filter((a) => !a.pausado)
  const main = agents.find((a) => a.id === panel.workspace.ajustes.principalId)
  const alvo = agents.find((a) => a.id === para) ?? main ?? agents[0]
  if (!alvo) return null
  const skills = panel.habilidades.filter((x) => !x.agenteId)
  const canSend = Boolean(request.trim() || files.length) && !sending
  const send = async (text = request) => {
    if (!text.trim() && !files.length) return
    setSending(true)
    setError('')
    try {
      const c =
        panel.conversas.find((x) => x.tipo === 'direct' && x.agenteId === alvo.id) ??
        (await api.conversaCom(ws, alvo.id))
      const attachments = await Promise.all(files.map(async (f) => (await api.anexa(ws, c.id, f)).id))
      await api.envia(ws, c.id, text.trim(), null, attachments)
      setRequest('')
      setFiles([])
      go(`/w/${ws}/c/${c.id}`)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSending(false)
    }
  }
  return (
    <div className="ini-pedir">
      <form
        className="ini-campo"
        onSubmit={(e) => {
          e.preventDefault()
          send()
        }}
      >
        <Menu
          rotulo={t('inbox.ask.add')}
          gatilho={<Icon nome="mais" tamanho={18} />}
          classeBase="ini-mais"
          itens={[
            {
              rotulo: t('inbox.ask.attach'),
              icone: 'arquivo',
              faz: () => fileField.current?.click(),
            },
            ...skills.map((x) => ({
              rotulo: x.titulo,
              icone: 'raio',
              faz: () => send(`/${x.nome}`),
            })),
          ]}
        />
        <input
          ref={fileField}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            const fresh = [...(e.target.files ?? [])]
            setFiles((a) => [...a, ...fresh])
            e.target.value = ''
          }}
        />
        <input
          ref={requestField}
          className="ini-texto"
          value={request}
          onChange={(e) => setRequest(e.target.value)}
          placeholder={t(askPlaceholderKey(wide), { nome: alvo.nome })}
          aria-label={t('inbox.ask.label')}
        />
        <span className="ini-agente">
          <Choice
            rotulo={t('inbox.ask.toWhich')}
            variante="fantasma"
            valor={alvo.id}
            opcoes={agentOptions(agents)}
            muda={setFor}
          />
        </span>
        <DictateButton ws={ws} campo={requestField} texto={request} muda={setRequest} />
        <button type="submit" className="ini-enviar" aria-label={t('inbox.send')} disabled={!canSend}>
          <Icon nome="enviar" tamanho={18} />
        </button>
      </form>
      {(files.length > 0 || skills.length > 0) && (
        <div className="ini-atalhos">
          {files.map((f, n) => (
            <button
              key={`${f.name}-${f.size}-${f.lastModified}`}
              type="button"
              className="ini-atalho"
              aria-label={t('inbox.ask.remove', { nome: f.name })}
              onClick={() => setFiles((a) => a.filter((_, i) => i !== n))}
            >
              <Icon nome="arquivo" tamanho={12} /> {f.name} <Icon nome="x" tamanho={11} />
            </button>
          ))}
          {skills.slice(0, 3).map((x) => (
            <button
              key={x.id}
              type="button"
              className="ini-atalho"
              onClick={() => send(`/${x.nome}`)}
              title={x.descricao}
            >
              <Icon nome="raio" tamanho={12} /> {x.titulo}
            </button>
          ))}
        </div>
      )}
      {error && (
        <p className="erro-texto pequeno" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

function WorkingNow({ ativas }: { ativas: Run[] }) {
  const { t, plural } = useT()
  const ws = useAppState((e) => e.ws) as string
  const agents = useAppState((e) => e.painel?.agentes) ?? []
  const conversations = useAppState((e) => e.painel?.conversas) ?? []
  const [everything, setEverything] = useState(false)
  const { lista, escondidas, naFila } = seenNow(ativas, everything)
  const free = agents.filter((a) => !a.pausado && !ativas.some((e) => e.agenteId === a.id)).length
  return (
    <section className="ini-secao" aria-label={t('inbox.now.label')}>
      <div className="ini-titulo">
        <h2>{t('inbox.now.label')}</h2>
      </div>
      <div className="ini-agora">
        {lista.map((e) => {
          const a = agents.find((x) => x.id === e.agenteId)
          if (!a) return null
          const done = e.passos.filter((p) => p.estado === 'feito').length
          const step = Math.min(e.passos.length, done + 1)
          const c = e.conversaId ?? conversations.find((x) => x.agenteId === a.id)?.id
          return (
            <div key={e.id} className="ini-agora-item">
              <button
                type="button"
                className="ini-agora-abre"
                onClick={() => c && go(`/w/${ws}/c/${c}${e.threadId ? `/t/${e.threadId}` : ''}`)}
              >
                <Broto cor={a.cor} estado={a.estado} expressao={a.expressao} agenteId={a.id} tamanho={40} />
                <span className="ini-textos">
                  <span className="ini-item-titulo">{e.titulo}</span>
                  <span className="ini-item-sub">
                    {a.nome} ·{' '}
                    {e.estado === 'queued'
                      ? t('inbox.now.queued')
                      : t('inbox.now.since', { tempo: duration(e.criadoEm) })}
                    {e.passos.length ? ` · ${t('inbox.now.step', { passo: step, n: e.passos.length })}` : ''}
                  </span>
                  {e.passos.length > 0 && (
                    <span className="ini-barra" aria-hidden="true">
                      <span style={{ width: `${(done / e.passos.length) * 100}%` }} />
                    </span>
                  )}
                </span>
              </button>
              <button
                type="button"
                className="cxa-botao fantasma"
                aria-label={t('inbox.now.stopNamed', { titulo: e.titulo })}
                onClick={() => api.para(ws, e.id)}
              >
                {t('inbox.now.stop')}
              </button>
            </div>
          )
        })}
        {!ativas.length && <p className="ini-vazio">{t('inbox.now.nobody')}</p>}
        {(escondidas > 0 || everything) && ativas.length > SEEN_NOW && (
          <button
            type="button"
            className="ini-agora-rodape"
            aria-expanded={everything}
            onClick={() => setEverything(!everything)}
          >
            {everything
              ? t('inbox.now.less')
              : `${t('inbox.now.more', { n: escondidas })}${naFila ? t('inbox.now.moreQueued', { n: naFila }) : ''}`}
          </button>
        )}
        <button type="button" className="ini-agora-rodape" onClick={() => go(`/w/${ws}/work/operation`)}>
          <span className="ini-estica">
            {[naFila ? t('inbox.now.inQueue', { n: naFila }) : '', plural('inbox.now.free', free)]
              .filter(Boolean)
              .join(', ')}
          </span>
          {t('inbox.now.operation')}
          <Icon nome="direita" tamanho={14} />
        </button>
      </div>
    </section>
  )
}

function Today({ rotinas }: { rotinas: RoutineDetail[] }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const agents = useAppState((e) => e.painel?.agentes) ?? []
  const today = new Date().setHours(0, 0, 0, 0)
  const lines = rotinas
    .map((r) => {
      const ran = (r.ultimaEm ?? 0) >= today
      const at = (ran ? r.ultimaEm : r.proximaEm) ?? 0
      const state = ran
        ? r.ultimoEstado === 'failed'
          ? 'failed'
          : r.ultimoEstado === 'running'
            ? 'running'
            : 'done'
        : at >= today + DAY
          ? 'tomorrow'
          : 'routine'
      return { r, em: at, estado: state } as const
    })
    .filter((x) => x.em)
    .sort((a, b) => a.em - b.em)
    .slice(0, 5)
  return (
    <section className="ini-secao" aria-label={t('inbox.today.label')}>
      <div className="ini-titulo leve">
        <h2>{t('inbox.today.label')}</h2>
      </div>
      <ul className="ini-hoje">
        {lines.map(({ r, em, estado }) => {
          const a = agents.find((x) => x.id === r.agenteId)
          return (
            <li key={r.id}>
              <button type="button" onClick={() => go(`/w/${ws}/work/routines`)}>
                <span className="ini-hora">{baseHour(em)}</span>
                <span className={`ini-nome ${estado === 'done' ? 'feito' : ''}`}>{r.nome}</span>
                {a && (
                  <span role="img" aria-label={a.nome} className="ini-mini">
                    <Broto cor={a.cor} estado="idle" agenteId={a.id} tamanho={18} />
                  </span>
                )}
                <span className={`ini-estado ${estado}`}>{t(`inbox.today.${estado}`)}</span>
              </button>
            </li>
          )
        })}
        {!lines.length && <li className="ini-vazio">{t('inbox.today.empty')}</li>}
      </ul>
    </section>
  )
}

function Deliveries({ entregas }: { entregas: Delivery[] }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const agents = useAppState((e) => e.painel?.agentes) ?? []
  return (
    <section className="ini-secao" aria-label={t('inbox.files.label')}>
      <div className="ini-titulo leve">
        <h2>{t('inbox.files.label')}</h2>
        <button type="button" className="ini-link" onClick={() => go(`/w/${ws}/library/files`)}>
          {t('inbox.files.all')}
        </button>
      </div>
      <div className="ini-entregas">
        {entregas.slice(0, 3).map((e) => (
          <a key={e.id} href={api.urlEntrega(ws, e.id)} target="_blank" rel="noreferrer">
            <span className="ini-formato">{e.formato.toUpperCase()}</span>
            <span className="ini-textos">
              <span className="ini-item-titulo">{e.titulo}</span>
              <span className="ini-item-sub">
                {[agents.find((a) => a.id === e.agenteId)?.nome, timeShort(e.criadoEm)]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </span>
          </a>
        ))}
      </div>
    </section>
  )
}

function LimitNotice() {
  const { t } = useT()
  const usage = useAppState((e) => e.painel?.meuUso)
  const ws = useAppState((e) => e.ws) as string
  if (!usage?.limite || usage.gasto < usage.limite * 0.8) return null
  const inIn = usage.gasto >= usage.limite
  const v = (x: number) =>
    `US$ ${x.toLocaleString(currentLanguage(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  return (
    <output className={`aviso-limite ${inIn ? 'no' : 'perto'}`}>
      <Icon nome="aviso" tamanho={16} />
      <span>
        <strong>{inIn ? t('inbox.limit.reached') : t('inbox.limit.near')}</strong>{' '}
        {t('inbox.limit.of', { gasto: v(usage.gasto), limite: v(usage.limite) })}{' '}
        {inIn
          ? usage.noLimite === 'parar'
            ? t('inbox.limit.stop')
            : t('inbox.limit.goOn')
          : t('inbox.limit.left', { valor: v(usage.limite - usage.gasto) })}
      </span>
      <button type="button" className="link-botao" onClick={() => go(`/w/${ws}/team/governance`)}>
        {t('inbox.limit.view')}
      </button>
    </output>
  )
}
