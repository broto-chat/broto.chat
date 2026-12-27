import { type FormEvent, useState } from 'react'
import { ApiError, api } from '../client/api'
import { useT } from '../common/i18n'
import { Button, Field } from '../primitives/base'
import { InputCard, TrioInput } from '../primitives/InputCard'
import { waitText } from './forgottenPassword'

export function ForgotPassword({ initialEmail, onBack }: { initialEmail: string; onBack: () => void }) {
  const { t } = useT()
  const [email, setEmail] = useState(initialEmail)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [response, setResponse] = useState<{ texto: string; email: boolean } | null>(null)

  const send = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const r = await api.esqueciSenha(email)
      setResponse({ texto: r.texto, email: r.email })
    } catch (x) {
      setError(x instanceof ApiError && x.espera ? waitText(x.espera) : (x as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <InputCard
      simple
      step="esqueci"
      header={<TrioInput large expression="heureux" busy={busy} />}
      outside={t('shell.signIn.tagline')}
    >
      <form className="entrada-form" onSubmit={send}>
        <h1>{t('shell.signIn.forgot')}</h1>
        {response ? (
          <>
            <p className="entrada-suave" role="status">
              {response.email ? response.texto : t('shell.password.noEmail')}
            </p>
            {response.email && <p className="entrada-suave">{t('shell.password.linkValid')}</p>}
          </>
        ) : (
          <>
            <p className="entrada-suave">{t('shell.password.enterEmail')}</p>
            <Field label={t('shell.signIn.email')}>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoFocus
                autoComplete="email"
              />
            </Field>
            {error && (
              <p className="erro-texto" role="alert">
                {error}
              </p>
            )}
            <Button tipo="principal" type="submit" disabled={busy} className="entrada-botao">
              {t('shell.password.sendLink')}
            </Button>
          </>
        )}
        <p className="entrada-rodape">
          <button type="button" className="link-botao" onClick={onBack}>
            {t('shell.password.backToSignIn')}
          </button>
        </p>
      </form>
    </InputCard>
  )
}
