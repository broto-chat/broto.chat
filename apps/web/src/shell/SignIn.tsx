import { type FormEvent, useState } from 'react'
import { ApiError, api } from '../client/api'
import type { OpenInvite } from '../client/responses'
import { go } from '../client/route'
import { change } from '../client/store'
import { useT } from '../common/i18n'
import { forgetServerReason } from '../common/serverReason'
import { useLoad } from '../hooks/load'
import { react } from '../primitives/Broto'
import { Button, Field } from '../primitives/base'
import { Icon } from '../primitives/Icon'
import { InputCard, TrioInput } from '../primitives/InputCard'
import { ForgotPassword } from './ForgotPassword'
import { ServerPanel } from './ServerPanel'
import { SignInOnThisComputer } from './SignInOnThisComputer'
import { SwitchServer } from './SwitchServer'
import { signInNotice } from './signInNotice'

export function SignIn({
  primeiroAcesso,
  convite,
}: {
  primeiroAcesso: boolean
  convite?: OpenInvite | undefined
}) {
  const { t } = useT()
  const [mode, setMode] = useState<'entrar' | 'cadastro' | 'esqueci'>(
    primeiroAcesso || convite ? 'cadastro' : 'entrar',
  )
  const [nome, setName] = useState('')
  const [email, setEmail] = useState(convite?.email ?? '')
  const [code, setCode] = useState('')
  const [requestCode, setRequestCode] = useState(false)
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [workspace, setWorkspace] = useState('')
  const [back] = useState(() =>
    typeof location === 'object' ? signInNotice(location.search, document.cookie) : null,
  )
  const [error, setError] = useState(() => (back ? back.reason || t('shell.signIn.failed') : ''))
  useLoad(() => {
    if (!back) return
    history.replaceState(null, '', location.pathname + back.rest)
    document.cookie = forgetServerReason
  }, [back])
  const [busy, setBusy] = useState(false)
  const [sso, setSso] = useState<{ id: string; nome: string; exigir: boolean }[]>([])

  const searchSso = mode === 'entrar' && /@[^@\s]+\.[a-z]{2,}$/i.test(email)
  useLoad(
    () => {
      if (!searchSso) return setSso([])
      api
        .ssoDescobre(email)
        .then(setSso)
        .catch(() => setSso([]))
    },
    [email, mode],
    { espera: searchSso ? 350 : 0 },
  )
  const ssoOnly = sso.some((x) => x.exigir)
  const enterSso = (id: string) => {
    location.href = `/api/sso/${id}/start?email=${encodeURIComponent(email)}`
  }
  const [focus, setFocus] = useState<'texto' | 'senha' | null>(null)
  const wide = typeof matchMedia === 'function' && matchMedia('(min-width: 64rem)').matches
  const look =
    focus === 'senha'
      ? wide
        ? 'esquerda'
        : 'cima'
      : focus === 'texto'
        ? wide
          ? 'direita'
          : 'baixo'
        : undefined
  const focusWhere = (f: 'texto' | 'senha') => ({ onFocus: () => setFocus(f), onBlur: () => setFocus(null) })

  const send = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      let account =
        mode === 'entrar'
          ? await api.entrar({ email, senha: password, ...(requestCode ? { codigo: code } : {}) })
          : await api.cadastro({
              nome,
              email,
              senha: password,
              ...(convite ? { convite: convite.token } : workspace.trim() ? { workspace } : {}),
            })
      if (convite && mode === 'entrar') {
        const r = await api.aceitaConvite(convite.token).catch(() => null)
        if (r) account = { ...account, workspaces: r.workspaces }
      }
      if (convite) {
        const fresh = account.workspaces?.find((w) => w.nome === convite.workspace)
        if (fresh) go(`/w/${fresh.id}`, true)
      }
      react('entrar', 'respondeu')
      await new Promise((r) => setTimeout(r, 450))
      change(() => ({ conta: account }))
    } catch (x) {
      if (x instanceof ApiError && x.dados?.precisaCodigo) {
        setRequestCode(true)
        setError(requestCode ? x.message : '')
        react('entrar', requestCode ? 'triste' : 'attentif')
        return
      }
      setError((x as Error).message)
      react('entrar', 'triste')
    } finally {
      setBusy(false)
    }
  }

  if (mode === 'esqueci') return <ForgotPassword emailInicial={email} voltar={() => setMode('entrar')} />

  const title = convite
    ? t('shell.signIn.joinTeam', { team: convite.workspace })
    : mode === 'entrar'
      ? t('shell.signIn.title')
      : primeiroAcesso
        ? t('shell.signIn.start')
        : t('shell.signIn.createAccount')
  const expression = focus === 'senha' ? 'timide' : focus ? 'attentif' : 'heureux'
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

  return (
    <InputCard
      simples
      passo={mode}
      cabecalho={
        <TrioInput grande expressao={expression} olhar={look} ocupado={busy} seguir={!focus && !reduced} />
      }
      fora={
        <>
          <ServerPanel />
          {!convite && <SwitchServer />}
        </>
      }
    >
      <form className="entrada-form" onSubmit={send}>
        {convite && <p className="entrada-sobretitulo">{t('shell.signIn.invite')}</p>}
        <h1>{title}</h1>
        {convite ? (
          <p className="entrada-suave">
            {t('shell.signIn.invited', { team: convite.workspace })}{' '}
            {mode === 'cadastro' ? t('shell.signIn.inviteCreate') : t('shell.signIn.inviteAccept')}
          </p>
        ) : mode === 'entrar' ? (
          <p className="entrada-suave">{t('shell.signIn.subtitle')}</p>
        ) : null}
        {mode === 'cadastro' && (
          <Field rotulo={t('shell.signIn.yourName')}>
            <input
              value={nome}
              onChange={(e) => setName(e.target.value)}
              required
              autoComplete="name"
              {...focusWhere('texto')}
            />
          </Field>
        )}
        <Field rotulo={t('shell.signIn.email')}>
          <input
            type="email"
            placeholder={t('shell.signIn.emailPlaceholder')}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
            {...focusWhere('texto')}
          />
        </Field>
        {!ssoOnly && (
          <div className="campo">
            <span className="entrada-rotulos">
              <label className="campo-rotulo" htmlFor="entrada-senha">
                {t('shell.signIn.password')}
              </label>
              {mode === 'entrar' && (
                <button type="button" className="link-botao" onClick={() => setMode('esqueci')}>
                  {t('shell.signIn.forgot')}
                </button>
              )}
            </span>
            <span className="entrada-senha">
              <input
                id="entrada-senha"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={mode === 'cadastro' ? 8 : 1}
                autoComplete={mode === 'entrar' ? 'current-password' : 'new-password'}
                {...focusWhere('senha')}
              />
              <button
                type="button"
                className="botao-icone"
                aria-label={t('shell.signIn.showPassword')}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((v) => !v)}
              >
                <Icon nome="olho" tamanho={17} />
              </button>
            </span>
            {mode === 'cadastro' && <span className="campo-dica">{t('shell.signIn.passwordHint')}</span>}
          </div>
        )}
        {requestCode && mode === 'entrar' && (
          <Field rotulo={t('shell.signIn.code')} dica={t('shell.signIn.codeHint')}>
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              required
              className="campo-codigo"
              {...focusWhere('texto')}
            />
          </Field>
        )}
        {mode === 'cadastro' && !convite && (
          <Field rotulo={t('shell.signIn.teamName')} dica={t('shell.signIn.teamNameHint')}>
            <input
              value={workspace}
              onChange={(e) => setWorkspace(e.target.value)}
              placeholder={t('shell.signIn.teamPlaceholder')}
              {...focusWhere('texto')}
            />
          </Field>
        )}
        {error && (
          <p className="erro-texto" role="alert">
            {error}
          </p>
        )}
        {!ssoOnly && (
          <Button tipo="principal" type="submit" disabled={busy} className="entrada-botao">
            {mode === 'entrar' ? t('shell.signIn.submit') : t('shell.signIn.createAndEnter')}
          </Button>
        )}
        {mode === 'entrar' &&
          sso.map((w) => (
            <Button
              key={w.id}
              tipo={ssoOnly ? 'principal' : 'secundario'}
              icone="cadeado"
              onClick={() => enterSso(w.id)}
            >
              {t('shell.signIn.sso', { name: w.nome })}
            </Button>
          ))}
        {mode === 'entrar' && sso.length > 0 && (
          <p className="entrada-dica-sso">{t('shell.signIn.ssoHint')}</p>
        )}
        {mode === 'entrar' && !convite && (
          <SignInOnThisComputer
            aoEntrar={(account) => {
              react('entrar', 'respondeu')
              change(() => ({ conta: account }))
            }}
          />
        )}
        <p className="entrada-rodape">
          {mode === 'entrar' ? t('shell.signIn.noAccount') : t('shell.signIn.haveAccount')}{' '}
          <button
            type="button"
            className="link-botao"
            onClick={() => setMode(mode === 'entrar' ? 'cadastro' : 'entrar')}
          >
            {mode === 'entrar' ? t('shell.signIn.createOne') : t('shell.signIn.submit')}
          </button>
        </p>
      </form>
    </InputCard>
  )
}
