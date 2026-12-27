import type { Session } from '@broto/types'
import { useRef, useState } from 'react'
import { api } from '../../client/api'
import { go } from '../../client/route'
import { useAppState } from '../../client/store'
import { exitFromAccount } from '../../common/exit'
import { useT } from '../../common/i18n'
import { useFetched } from '../../hooks/fetched'
import { useLoad } from '../../hooks/load'
import { useInterval } from '../../hooks/teamPackage'
import { Button, Interruptor, Label, when } from '../../primitives/base'
import { Icon } from '../../primitives/Icon'
import { Line } from '../../primitives/Line'
import { Loaded } from '../../primitives/Loaded'
import { updatePerson } from './Account'
import {
  changedPassword,
  errorMessage,
  labelDelete,
  requestCode,
  securityAccountClock,
  tokensNotice,
  waitFromError,
} from './securityAccount'

function CodeField({
  value,
  onChange,
  ref,
}: {
  value: string
  onChange: (v: string) => void
  ref?: React.Ref<HTMLInputElement>
}) {
  const { t } = useT()
  return (
    <input
      ref={ref}
      inputMode="numeric"
      autoComplete="one-time-code"
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
      placeholder={t('settings.security.code.placeholder')}
      aria-label={t('settings.security.code.label')}
      className="campo-codigo"
    />
  )
}

function useWait() {
  const [until, setUntil] = useState(0)
  const [remain, setRemain] = useState(0)
  const [free, setFree] = useState(false)
  useInterval(
    () => {
      const s = Math.max(0, Math.ceil((until - Date.now()) / 1000))
      setRemain(s)
      if (s === 0) {
        setUntil(0)
        setFree(true)
      }
    },
    until ? 1000 : null,
    true,
  )
  const start = (x: unknown) => {
    const s = waitFromError(x)
    if (!s) return
    setFree(false)
    setUntil(Date.now() + s * 1000)
  }
  return { resta: remain, livre: free, comeca: start }
}

function WaitEnd({ free }: { free: boolean }) {
  const { t } = useT()
  return (
    <span className="so-leitor" aria-live="polite">
      {free ? t('settings.security.canRetry') : ''}
    </span>
  )
}

export function Password({ onSwitch, children }: { onSwitch: () => void; children?: React.ReactNode }) {
  const { t } = useT()
  const twoFactors = useAppState((e) => Boolean(e.conta?.pessoa?.doisFatores))
  const [openItem, setOpenItem] = useState(false)
  const [current, setCurrent] = useState('')
  const [fresh, setNew] = useState('')
  const [code, setCode] = useState('')
  const [tokens, setTokens] = useState(0)
  const [deleteTokens, setDeleteTokens] = useState(false)
  const [sending, setSending] = useState(false)
  const [msg, setMsg] = useState<{ papel: string; texto: string } | null>(null)
  const refCode = useRef<HTMLInputElement>(null)
  const wait = useWait()
  useLoad(() => {
    if (!openItem) return
    api
      .sessoes()
      .then((l) => setTokens(l.filter((s) => s.tipo === 'token').length))
      .catch(() => setTokens(0))
  }, [openItem])
  const close = () => {
    setOpenItem(false)
    setCurrent('')
    setNew('')
    setCode('')
    setDeleteTokens(false)
  }
  const ready = current && fresh.length >= 8 && (!twoFactors || code.length === 6)
  return (
    <section className="grupo-ajustes">
      <h3>{t('settings.security.title')}</h3>
      <div className="lista-ajustes">
        <Line title={t('settings.security.password.title')} text={t('settings.security.password.hint')}>
          {!openItem && (
            <Button
              pequeno
              tipo="secundario"
              onClick={() => {
                setMsg(null)
                setOpenItem(true)
              }}
            >
              {t('settings.security.change')}
            </Button>
          )}
        </Line>
        {openItem && (
          <form
            className="linha-ajuste form-senha"
            onSubmit={async (e) => {
              e.preventDefault()
              setMsg(null)
              setSending(true)
              try {
                const r = await api.mudaSenha(current, fresh, {
                  ...(twoFactors ? { codigo: code } : {}),
                  ...(deleteTokens ? { apagarTokens: true } : {}),
                })
                setMsg({ papel: 'pronto', texto: changedPassword(r) })
                close()
                onSwitch()
              } catch (x) {
                setMsg({ papel: 'erro', texto: errorMessage(x) })
                wait.comeca(x)
                if (requestCode(x)) {
                  setCode('')
                  refCode.current?.focus()
                }
              } finally {
                setSending(false)
              }
            }}
          >
            <input
              type="password"
              autoComplete="current-password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              placeholder={t('settings.security.password.current')}
              aria-label={t('settings.security.password.current')}
            />
            <input
              type="password"
              autoComplete="new-password"
              value={fresh}
              onChange={(e) => setNew(e.target.value)}
              placeholder={t('settings.security.password.new')}
              aria-label={t('settings.security.password.newLabel')}
              minLength={8}
            />
            {twoFactors && <CodeField ref={refCode} value={code} onChange={setCode} />}
            {tokens > 0 && (
              <div className="aviso-tokens">
                <p className="aviso-tokens-texto">
                  <Icon name="aviso" size={14} />
                  {tokensNotice(tokens)}
                </p>
                <label className="aviso-tokens-opcao">
                  <Interruptor
                    label={labelDelete(tokens)}
                    enabled={deleteTokens}
                    onChange={setDeleteTokens}
                  />
                  <span aria-hidden="true">{labelDelete(tokens)}</span>
                </label>
              </div>
            )}
            <Button pequeno tipo="principal" type="submit" disabled={!ready || sending || wait.resta > 0}>
              {wait.resta > 0
                ? t('settings.security.tryIn', { tempo: securityAccountClock(wait.resta) })
                : t('settings.security.save')}
            </Button>
            <Button pequeno tipo="fantasma" onClick={close}>
              {t('settings.security.cancel')}
            </Button>
            <WaitEnd free={wait.livre} />
          </form>
        )}
        {children}
      </div>
      {msg && (
        <p className={`papel-texto-${msg.papel} pequeno`} role={msg.papel === 'erro' ? 'alert' : 'status'}>
          {msg.texto}
        </p>
      )}
    </section>
  )
}

export function TwoFactors() {
  const { t } = useT()
  const person = useAppState((e) => e.conta?.pessoa)
  const [fresh, setNew] = useState<{ segredo: string; link: string } | null>(null)
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [turningOff, setTurningOff] = useState(false)
  const [offCode, setOffCode] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const refCode = useRef<HTMLInputElement>(null)
  const wait = useWait()
  if (!person) return null
  const enabled = Boolean(person.doisFatores)
  const closeTurnOff = () => {
    setTurningOff(false)
    setPassword('')
    setOffCode('')
    setError('')
  }
  return (
    <>
      <Line
        title={t('settings.security.twoStep.title')}
        text={enabled ? t('settings.security.twoStep.on') : t('settings.security.twoStep.off')}
      >
        {enabled
          ? !turningOff && (
              <Button pequeno tipo="fantasma" onClick={() => setTurningOff(true)}>
                {t('settings.security.turnOff')}
              </Button>
            )
          : !fresh && (
              <Button
                pequeno
                tipo="secundario"
                icone="escudo"
                onClick={async () => {
                  setError('')
                  setNew(await api.iniciaDoisFatores())
                }}
              >
                {t('settings.security.turnOn')}
              </Button>
            )}
      </Line>
      {fresh && !enabled && (
        <form
          className="linha-ajuste dois-fatores"
          onSubmit={async (e) => {
            e.preventDefault()
            setError('')
            try {
              updatePerson(await api.ligaDoisFatores(fresh.segredo, code))
              setNew(null)
              setCode('')
            } catch (x) {
              setError(errorMessage(x))
            }
          }}
        >
          <ol>
            <li>
              {t('settings.security.twoStep.add')}{' '}
              <code className="segredo-totp">{fresh.segredo.replace(/(.{4})/g, '$1 ').trim()}</code>{' '}
              <a href={fresh.link} className="link-botao pequeno">
                {t('settings.security.twoStep.open')}
              </a>
            </li>
            <li>{t('settings.security.twoStep.type')}</li>
          </ol>
          <span className="linha">
            <CodeField value={code} onChange={setCode} />
            <Button pequeno tipo="principal" type="submit" disabled={code.length !== 6}>
              {t('settings.security.confirm')}
            </Button>
            <Button pequeno tipo="fantasma" onClick={() => setNew(null)}>
              {t('settings.security.cancel')}
            </Button>
          </span>
        </form>
      )}
      {turningOff && enabled && (
        <form
          className="linha-ajuste form-senha"
          onSubmit={async (e) => {
            e.preventDefault()
            setError('')
            setSending(true)
            try {
              updatePerson(await api.desligaDoisFatores(password, offCode))
              closeTurnOff()
            } catch (x) {
              setError(errorMessage(x))
              wait.comeca(x)
              if (requestCode(x)) {
                setOffCode('')
                refCode.current?.focus()
              }
            } finally {
              setSending(false)
            }
          }}
        >
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={t('settings.security.password.confirm')}
            aria-label={t('settings.security.password.yours')}
          />
          <CodeField ref={refCode} value={offCode} onChange={setOffCode} />
          <Button
            pequeno
            tipo="perigo"
            type="submit"
            disabled={!password || offCode.length !== 6 || sending || wait.resta > 0}
          >
            {wait.resta > 0
              ? t('settings.security.tryIn', { tempo: securityAccountClock(wait.resta) })
              : t('settings.security.turnOff')}
          </Button>
          <Button pequeno tipo="fantasma" onClick={closeTurnOff}>
            {t('settings.security.cancel')}
          </Button>
          <WaitEnd free={wait.livre} />
        </form>
      )}
      {error && (
        <p className="erro-texto pequeno" role="alert">
          {error}
        </p>
      )}
    </>
  )
}

export function Sessions() {
  const { t } = useT()
  const ws = useAppState((e) => e.ws)
  const personId = useAppState((e) => e.conta?.pessoa?.id)
  const sessions = useFetched<Session[]>(() => api.sessoes(), [])
  const [tokenName, setTokenName] = useState('')
  const [token, setToken] = useState<string | null>(null)
  const [insecureUrl, setInsecureUrl] = useState(false)
  const [copied, setCopied] = useState(false)
  const load = () =>
    api
      .sessoes()
      .then((next) => sessions.change(() => next))
      .catch(() => {})
  const browsers = sessions.data?.filter((s) => s.tipo === 'browser') ?? []
  const tokens = sessions.data?.filter((s) => s.tipo === 'token') ?? []
  const line = (s: Session) => (
    <div key={s.id} className="linha-ajuste">
      <Icon name={s.tipo === 'token' ? 'terminal' : 'computador'} size={18} />
      <div className="item-textos">
        <span className="item-nome">
          {s.nome ||
            (s.tipo === 'token'
              ? t('settings.security.session.token')
              : t('settings.security.session.browser'))}
          {s.atual && (
            <Label kind="pronto" icon="ok">
              {t('settings.security.session.this')}
            </Label>
          )}
        </span>
        <span className="item-sub">
          {s.usadoEm
            ? t('settings.security.session.used', { quando: when(s.usadoEm), criado: when(s.criadoEm) })
            : t('settings.security.session.never', { criado: when(s.criadoEm) })}
        </span>
      </div>
      {!s.atual && (
        <Button
          pequeno
          tipo="fantasma"
          onClick={async () => {
            await api.fechaSessao(s.id)
            sessions.change((list) => list.filter((x) => x.id !== s.id))
            load()
          }}
        >
          {s.tipo === 'token' ? t('settings.security.session.delete') : t('settings.security.session.leave')}
        </Button>
      )}
    </div>
  )
  return (
    <>
      <section className="grupo-ajustes">
        <h3>{t('settings.security.open')}</h3>
        <div className="lista-ajustes">
          <Loaded work={sessions}>{() => browsers.map(line)}</Loaded>
          <div className="linha-ajuste">
            <Icon name="grade" size={18} />
            <div className="item-textos">
              <span className="item-nome">{t('settings.pairPhone.title')}</span>
              <span className="item-sub">{t('settings.account.pairHint')}</span>
            </div>
            <Button pequeno onClick={() => go(`/w/${ws}/settings/where`)}>
              {t('settings.pairPhone.show')}
            </Button>
          </div>
          <button
            type="button"
            className="linha-ajuste linha-acao sair-navegador"
            onClick={() => exitFromAccount(personId)}
          >
            {t('settings.account.signOutHere')}
          </button>
        </div>
      </section>
      <section className="grupo-ajustes">
        <h3>{t('settings.security.tokens.title')}</h3>
        <p className="discreto pequeno">
          {t('settings.security.tokens.use')}
          <code>broto</code>
          {t('settings.security.tokens.or')}
          <code>Authorization: Bearer brt_…</code>
          {t('settings.security.tokens.valid')}
        </p>
        <div className="lista-ajustes">
          {sessions.failed && <div className="linha-ajuste discreto">{t('ui.states.failedTitle')}</div>}
          {tokens.map(line)}
          <form
            className="linha-ajuste"
            onSubmit={async (e) => {
              e.preventDefault()
              if (!tokenName.trim()) return
              const r = await api.criaToken(tokenName.trim())
              setToken(r.token)
              setInsecureUrl(Boolean(r.urlInsegura))
              setTokenName('')
              load()
            }}
          >
            <input
              value={tokenName}
              onChange={(e) => setTokenName(e.target.value)}
              placeholder={t('settings.security.tokens.placeholder')}
              aria-label={t('settings.security.tokens.label')}
              maxLength={80}
            />
            <Button pequeno tipo="secundario" icone="mais" type="submit" disabled={!tokenName.trim()}>
              {t('settings.security.tokens.create')}
            </Button>
          </form>
        </div>
        {token && (
          <output className="token-novo">
            <p>{t('settings.security.tokens.copyNow')}</p>
            {insecureUrl && (
              <div className="aviso-url">
                <strong>{t('settings.security.tokens.insecure')}</strong>
                <span>{t('settings.security.tokens.insecureHint')}</span>
              </div>
            )}
            <code>{token}</code>
            <Button
              pequeno
              tipo="secundario"
              icone={copied ? 'ok' : 'copiar'}
              onClick={() => {
                navigator.clipboard?.writeText(token).then(() => {
                  setCopied(true)
                  setTimeout(() => setCopied(false), 1400)
                })
              }}
            >
              {copied ? t('settings.security.copied') : t('settings.security.copy')}
            </Button>
          </output>
        )}
      </section>
    </>
  )
}
