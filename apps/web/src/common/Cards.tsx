import { type Approval, countPoll, type Part } from '@broto/types'
import { type CSSProperties, useState } from 'react'
import { api, decisionError } from '../client/api'
import { go } from '../client/route'
import { useAppState } from '../client/store'
import { ApproveButton, type HowApproved } from '../primitives/ApproveButton'
import { Button, baseHour, Label } from '../primitives/base'
import { Icon } from '../primitives/Icon'
import { missFor } from '../primitives/missFor'
import { useT } from './i18n'
import { UndoChange } from './Management'
import { RISK, update } from './pieces'
import { FormScreenHelp } from './ScreenHelp'
import { TextBlock } from './TextBlock'
import { maintains } from './team'

export function FormSecret({ aprovacao, compacto }: { aprovacao: Approval; compacto?: boolean }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const args = aprovacao.argumentos as { tipo?: string; nome?: string; site?: string; motivo?: string }
  const login = args.tipo === 'login'
  const [user, setUser] = useState('')
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const save = async () => {
    if (!value) return
    setBusy(true)
    setError('')
    try {
      await api.guardaSegredo(ws, aprovacao.id, value, login ? user : undefined, aprovacao.versao)
      setValue('')
    } catch (e) {
      setError(decisionError(e, update, (e as Error).message))
    } finally {
      setBusy(false)
    }
  }
  const reject = async () => {
    setBusy(true)
    await api
      .decide(ws, aprovacao.id, 'declined', false, undefined, aprovacao.versao)
      .catch((e) => setError(decisionError(e, update, (e as Error).message)))
    setBusy(false)
  }
  return (
    <form
      className={`form-segredo ${compacto ? 'compacto' : ''}`}
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      {!compacto && (
        <p className="discreto pequeno">
          <Icon nome="cadeado" tamanho={12} /> {login ? t('common.cards.login') : t('common.cards.key')}{' '}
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
            value={user}
            onChange={(e) => setUser(e.target.value)}
            aria-label={t('common.cards.user')}
          />
        )}
        <input
          className="campo"
          type="password"
          placeholder={login ? t('common.cards.passwordPlaceholder') : t('common.cards.keyPlaceholder')}
          autoComplete="new-password"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-label={login ? t('common.cards.password') : t('common.cards.keyValue')}
        />
      </div>
      <div className="linha">
        <span className="discreto pequeno">{t('common.cards.vaultNote')}</span>
        <span className="espaco" />
        <Button pequeno tipo="fantasma" disabled={busy} onClick={reject}>
          {t('common.governance.refuse')}
        </Button>
        <Button pequeno tipo="principal" icone="cadeado" disabled={busy || !value} type="submit">
          {t('common.cards.saveToVault')}
        </Button>
      </div>
      {error && <p className="erro-texto">{error}</p>}
    </form>
  )
}

export function PollCard({
  mensagemId,
  parte,
}: {
  mensagemId: string
  parte: Extract<Part, { tipo: 'poll' }>
}) {
  const { t, plural } = useT()
  const ws = useAppState((e) => e.ws) as string
  const members = useAppState((e) => e.painel?.membros) ?? []
  const eu = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const openItem = !parte.fechada && parte.fechaEm > Date.now()
  const { porOpcao, votantes } = countPoll(parte)
  const my = parte.votos[eu] ?? []
  const largest = Math.max(1, ...porOpcao.map((x) => x.length))
  const name = (id: string) =>
    id === eu ? t('common.team.you') : (members.find((p) => p.id === id)?.nome ?? t('common.cards.someone'))
  const vota = async (i: number) => {
    if (!openItem || busy) return
    const marked = my.includes(i)
    const fresh = parte.multipla ? (marked ? my.filter((x) => x !== i) : [...my, i]) : marked ? [] : [i]
    setBusy(true)
    setError('')
    try {
      await api.vota(ws, mensagemId, fresh)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <fieldset className={`cartao-enquete ${openItem ? '' : 'fechada'}`}>
      <legend className="escolhas-pergunta">{parte.pergunta}</legend>
      <div className="enquete-opcoes">
        {parte.opcoes.map((o, i) => {
          const who = porOpcao[i] ?? []
          const marked = my.includes(i)
          const expired = !openItem && who.length === largest && who.length > 0
          return (
            <button
              key={o}
              type="button"
              className={`enquete-opcao ${marked ? 'marcada' : ''} ${expired ? 'venceu' : ''}`}
              disabled={!openItem || busy}
              aria-pressed={marked}
              title={who.length ? who.map(name).join(', ') : t('common.cards.noVotes')}
              onClick={() => vota(i)}
              style={{ '--parte': `${(who.length / largest) * 100}%` } as CSSProperties}
            >
              <span className="enquete-barra" aria-hidden="true" />
              <span className="enquete-marca" aria-hidden="true">
                {marked && <Icon nome="ok" tamanho={12} />}
              </span>
              <span className="enquete-texto">{o}</span>
              <span className="enquete-conta">{who.length}</span>
            </button>
          )
        })}
      </div>
      <p className="escolhas-rodape">
        {plural('common.cards.votes', votantes)}
        {parte.multipla ? ` · ${t('common.cards.multiple')}` : ''} ·{' '}
        {openItem
          ? t('common.inboxAction.closesIn', { time: missFor(parte.fechaEm) })
          : t('common.cards.closed')}
      </p>
      {error && <p className="erro-texto">{error}</p>}
    </fieldset>
  )
}

export function ChoiceCard({
  mensagemId,
  parte,
}: {
  mensagemId: string
  parte: Extract<Part, { tipo: 'choices' }>
}) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const members = useAppState((e) => e.painel?.membros) ?? []
  const eu = useAppState((e) => e.conta?.pessoa?.id)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const r = parte.resposta
  const choose = async (i: number) => {
    if (r || busy) return
    setBusy(true)
    setError('')
    try {
      await api.escolhe(ws, mensagemId, i)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const who = r
    ? r.pessoaId === eu
      ? t('common.team.you')
      : (members.find((p) => p.id === r.pessoaId)?.nome ?? t('common.cards.someone'))
    : ''
  return (
    <fieldset
      className={`cartao-escolhas ${r ? 'respondido' : ''}`}
      onKeyDown={(e) => {
        const n = Number(e.key)
        if (!r && n >= 1 && n <= parte.opcoes.length && !e.metaKey && !e.ctrlKey && !e.altKey) {
          e.preventDefault()
          choose(n - 1)
        }
      }}
    >
      <legend className="escolhas-pergunta">{parte.pergunta}</legend>
      <div className="escolhas-opcoes">
        {parte.opcoes.map((o, i) => {
          const marked = r?.opcao === i
          return (
            <button
              key={o}
              type="button"
              className={`escolha ${marked ? 'marcada' : ''}`}
              disabled={Boolean(r) || busy}
              aria-pressed={r ? marked : undefined}
              onClick={() => choose(i)}
            >
              <span className="escolha-numero" aria-hidden="true">
                {marked ? <Icon nome="ok" tamanho={12} /> : i + 1}
              </span>
              <span>{o}</span>
            </button>
          )
        })}
      </div>
      {r ? (
        <p className="escolhas-rodape">
          {t('common.cards.answeredBy', { who: who })} · {baseHour(r.em)}
        </p>
      ) : (
        <p className="escolhas-rodape">
          {busy ? t('common.cards.sending') : t('common.cards.tapOrPress', { n: parte.opcoes.length })}
        </p>
      )}
      {error && <p className="erro-texto">{error}</p>}
    </fieldset>
  )
}

export function FormQuestion({ aprovacao }: { aprovacao: Approval }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const args = aprovacao.argumentos as { opcoes?: unknown; outra?: unknown }
  const options = Array.isArray(args.opcoes) ? args.opcoes.map(String).slice(0, 5) : []
  const free = args.outra !== false
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const reply = async (r: string) => {
    if (!r.trim()) return
    setBusy(true)
    setError('')
    try {
      await api.responde(ws, aprovacao.id, r.trim(), aprovacao.versao)
    } catch (e) {
      setError(decisionError(e, update, (e as Error).message))
    } finally {
      setBusy(false)
    }
  }
  const skip = async () => {
    setBusy(true)
    await api
      .decide(ws, aprovacao.id, 'declined', false, undefined, aprovacao.versao)
      .catch((e) => setError(decisionError(e, update, (e as Error).message)))
    setBusy(false)
  }
  return (
    <form
      className="form-pergunta"
      onSubmit={(e) => {
        e.preventDefault()
        reply(text)
      }}
    >
      <div className="opcoes-pergunta">
        {options.map((o) => (
          <Button key={o} pequeno disabled={busy} onClick={() => reply(o)}>
            {o}
          </Button>
        ))}
      </div>
      <div className="linha">
        {free && (
          <input
            className="campo"
            placeholder={t('common.cards.otherPlaceholder')}
            aria-label={t('common.cards.otherAnswer')}
            value={text}
            maxLength={2000}
            onChange={(e) => setText(e.target.value)}
          />
        )}
        {free && text.trim() && (
          <Button pequeno tipo="principal" type="submit" disabled={busy}>
            {t('common.cards.answer')}
          </Button>
        )}
        <span className="espaco" />
        <Button pequeno tipo="fantasma" disabled={busy} onClick={skip}>
          {t('common.cards.skip')}
        </Button>
      </div>
      {error && <p className="erro-texto">{error}</p>}
    </form>
  )
}

export function SpeechCard({ parte }: { parte: Extract<Part, { tipo: 'speech' }> }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  return (
    <button type="button" className="cartao-fala" onClick={() => go(`/w/${ws}/c/${parte.conversaId}`)}>
      <Icon nome="conversa" tamanho={14} />
      <span>
        {parte.onde.startsWith('#') ? t('common.cards.spokeIn') : t('common.cards.spokeWith')}{' '}
        <strong>{parte.onde}</strong>
      </span>
      <Icon nome="direita" tamanho={14} />
    </button>
  )
}

const OWN_FORM = new Set(['vault_request', 'ask', 'ask_help_on_screen'])

export function ApprovalCard({
  aprovacao,
  compacto,
  abrir,
}: {
  aprovacao: Approval
  compacto?: boolean
  abrir?: (() => void) | undefined
}) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const agent = useAppState((e) => e.painel?.agentes.find((a) => a.id === aprovacao.agenteId))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const decide = async (d: 'approved' | 'declined', always = false, how?: HowApproved, work = false) => {
    setBusy(true)
    setError('')
    try {
      await api.decide(ws, aprovacao.id, d, always, how, aprovacao.versao, work)
    } catch (e) {
      setError(decisionError(e, update, (e as Error).message))
    } finally {
      setBusy(false)
    }
  }
  const decided = aprovacao.estado !== 'pending'
  return (
    <div className={`cartao-aprovacao ${decided ? 'decidida' : ''} ${compacto ? 'compacto' : ''}`}>
      <div className="linha">
        {decided ? (
          <Label
            papel={aprovacao.estado === 'approved' ? 'pronto' : 'erro'}
            icone={aprovacao.estado === 'approved' ? 'ok' : 'x'}
          >
            {aprovacao.ferramenta === 'ask'
              ? aprovacao.estado === 'approved'
                ? t('common.cards.answered')
                : t('common.cards.noAnswer')
              : aprovacao.ferramenta === 'ask_help_on_screen'
                ? aprovacao.estado === 'approved'
                  ? t('common.cards.done')
                  : t('common.cards.couldnt')
                : aprovacao.estado === 'approved'
                  ? t('common.cards.approved')
                  : t('common.cards.refused')}
          </Label>
        ) : aprovacao.ferramenta === 'ask' ? (
          <Label papel="ia">{t('common.cards.question')}</Label>
        ) : aprovacao.ferramenta === 'ask_help_on_screen' ? (
          <Label papel="ia" icone="computador">
            {t('common.cards.needsScreen')}
          </Label>
        ) : (
          <Label papel="risco" icone="cadeado">
            {RISK[aprovacao.risco]}
          </Label>
        )}
        <span className="discreto">
          {agent?.nome ?? t('common.cards.agent')} · {baseHour(aprovacao.criadoEm)}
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
        <TextBlock texto={aprovacao.titulo} />
      </p>
      {aprovacao.resumo && <p className="aprovacao-resumo">{aprovacao.resumo}</p>}
      {aprovacao.motivo && (
        <p className="pedido-motivo">
          <Icon nome="escudo" tamanho={12} /> {t('common.cards.because', { reason: aprovacao.motivo })}
        </p>
      )}
      {!decided && aprovacao.ferramenta === 'vault_request' && <FormSecret aprovacao={aprovacao} />}
      {!decided && aprovacao.ferramenta === 'ask' && <FormQuestion aprovacao={aprovacao} />}
      {!decided && aprovacao.ferramenta === 'ask_help_on_screen' && <FormScreenHelp aprovacao={aprovacao} />}
      {decided && aprovacao.resposta && aprovacao.resposta !== 'feito' && (
        <p className="aprovacao-resumo">
          {t('common.cards.answerLabel')} <strong>{aprovacao.resposta}</strong>
        </p>
      )}
      {!decided && !OWN_FORM.has(aprovacao.ferramenta) && (
        <div className="linha">
          <ApproveButton
            pequeno
            irreversivel={aprovacao.irreversivel}
            disabled={busy}
            onAprova={(how) => decide('approved', false, how)}
          />
          <Button pequeno disabled={busy} onClick={() => decide('declined')}>
            {t('common.governance.refuse')}
          </Button>
          <span className="espaco" />
          {aprovacao.liberavel && !aprovacao.irreversivel && (
            <Button
              tipo="fantasma"
              pequeno
              disabled={busy}
              onClick={() => decide('approved', false, undefined, true)}
              title={t('common.cards.approveRestHint')}
            >
              {t('common.cards.approveRest')}
            </Button>
          )}
          {aprovacao.liberavel && !aprovacao.irreversivel && (
            <Button
              tipo="fantasma"
              pequeno
              disabled={busy}
              onClick={() => decide('approved', true)}
              title={t('common.cards.alwaysHint')}
            >
              {t('common.cards.always')}
            </Button>
          )}
        </div>
      )}
      {error && <p className="erro-texto">{error}</p>}
    </div>
  )
}

export function DeliveryCard({ parte }: { parte: Extract<Part, { tipo: 'delivery' }> }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  return (
    <div className="cartao-entrega">
      <span className="entrega-icone">
        <Icon nome="arquivo" tamanho={20} />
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

export function MemoryCard({
  parte,
  agenteId,
}: {
  parte: Extract<Part, { tipo: 'memory' }>
  agenteId: string
}) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const panel = useAppState((e) => e.painel)
  const me = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  const agent = panel?.agentes.find((a) => a.id === agenteId)
  const mayForget = !!panel && !!agent && maintains(panel, me, parte, agent)
  const [forgotten, setForgotten] = useState(false)
  return (
    <div className={`cartao-memoria ${forgotten ? 'esquecida' : ''}`}>
      <Icon nome="memoria" tamanho={15} />
      <span className="item-textos">
        <span className="memoria-rotulo">
          {forgotten ? t('common.cards.forgot') : t('common.cards.remembered')}
        </span>
        <span>{parte.texto}</span>
      </span>
      {!forgotten && mayForget && (
        <button
          type="button"
          className="link-botao pequeno"
          onClick={async () => {
            await api.apagaMemoria(ws, parte.memoriaId).catch(() => {})
            setForgotten(true)
          }}
        >
          {t('common.cards.forget')}
        </button>
      )}
    </div>
  )
}

export function PageCard({ parte }: { parte: Extract<Part, { tipo: 'page' }> }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  return (
    <button
      type="button"
      className="cartao-pagina"
      onClick={() => go(`/w/${ws}/biblioteca/wiki/${parte.paginaId}`)}
    >
      <Icon nome="biblioteca" tamanho={15} />
      <span className="item-textos">
        <span className="memoria-rotulo">
          {parte.nova ? t('common.cards.newNote') : t('common.cards.updatedBrain')}
        </span>
        <span>{parte.titulo}</span>
      </span>
      <Icon nome="direita" tamanho={14} />
    </button>
  )
}

export function ChangeCard({ parte }: { parte: Extract<Part, { tipo: 'change' }> }) {
  const { t } = useT()
  const [undone, setUndone] = useState(Boolean(parte.desfeita))
  return (
    <div className={`cartao-mudanca ${undone ? 'desfeita' : ''}`}>
      <span className="mudanca-titulo">
        {undone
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
      {!undone && <UndoChange parte={parte} aoDesfazer={() => setUndone(true)} />}
    </div>
  )
}
