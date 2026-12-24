import { type FormEvent, useState } from 'react'
import { ApiError, api } from '../cliente/api'
import { go } from '../cliente/route'
import { useT } from '../comum/i18n'
import { useAddressRollback } from '../ganchos/address'
import { Button, Field } from '../primitivas/base'
import { InputCard, TrioInput } from '../primitivas/InputCard'
import { hashToken, newPasswordError, waitText } from './forgottenPassword'

export function ResetPassword() {
  const { t } = useT()
  const [token] = useState(() => hashToken(location.hash))
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [error, setError] = useState('')
  const [expired, setExpired] = useState(false)
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)

  useAddressRollback(({ hash }) => Boolean(hash))

  const send = async (e: FormEvent) => {
    e.preventDefault()
    const e1 = newPasswordError(password, repeat)
    if (e1) return setError(e1)
    if (!token) return setExpired(true)
    setError('')
    setBusy(true)
    try {
      await api.redefineSenha(token, password)
      setDone(true)
    } catch (x) {
      if (x instanceof ApiError && x.espera) setError(waitText(x.espera))
      else if (x instanceof ApiError && x.status === 400 && /venceu|usado/i.test(x.message)) setExpired(true)
      else setError((x as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const signIn = () => go('/', true)

  return (
    <InputCard
      simples
      passo="esqueci"
      cabecalho={<TrioInput grande expressao="heureux" ocupado={busy} />}
      fora={t('shell.signIn.tagline')}
    >
      <form className="entrada-form" onSubmit={send}>
        {done ? (
          <>
            <h1>{t('shell.reset.done.title')}</h1>
            <p className="entrada-suave" role="status">
              {t('shell.reset.done.text')}
            </p>
            <Button tipo="principal" type="button" className="entrada-botao" onClick={signIn}>
              {t('shell.signIn.submit')}
            </Button>
          </>
        ) : expired || !token ? (
          <>
            <h1>{t('shell.reset.expired.title')}</h1>
            <p className="entrada-suave" role="alert">
              {t('shell.reset.expired.text')}
            </p>
            <Button tipo="principal" type="button" className="entrada-botao" onClick={signIn}>
              {t('shell.reset.expired.action')}
            </Button>
          </>
        ) : (
          <>
            <h1>{t('shell.reset.title')}</h1>
            <Field rotulo={t('shell.reset.newPassword')} dica={t('shell.signIn.passwordHint')}>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
                autoFocus
                autoComplete="new-password"
              />
            </Field>
            <Field rotulo={t('shell.reset.repeat')}>
              <input
                type="password"
                value={repeat}
                onChange={(e) => setRepeat(e.target.value)}
                required
                autoComplete="new-password"
              />
            </Field>
            {error && (
              <p className="erro-texto" role="alert">
                {error}
              </p>
            )}
            <Button tipo="principal" type="submit" disabled={busy} className="entrada-botao">
              {t('shell.reset.create')}
            </Button>
          </>
        )}
      </form>
    </InputCard>
  )
}
