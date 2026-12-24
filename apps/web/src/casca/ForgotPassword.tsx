import { type FormEvent, useState } from 'react'
import { ApiError, api } from '../cliente/api'
import { useT } from '../comum/i18n'
import { Button, Field } from '../primitivas/base'
import { InputCard, TrioInput } from '../primitivas/InputCard'
import { waitText } from './forgottenPassword'

export function ForgotPassword({ emailInicial, voltar }: { emailInicial: string; voltar: () => void }) {
  const { t } = useT()
  const [email, setEmail] = useState(emailInicial)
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
      simples
      passo="esqueci"
      cabecalho={<TrioInput grande expressao="heureux" ocupado={busy} />}
      fora={t('shell.signIn.tagline')}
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
            <Field rotulo={t('shell.signIn.email')}>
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
          <button type="button" className="link-botao" onClick={voltar}>
            {t('shell.password.backToSignIn')}
          </button>
        </p>
      </form>
    </InputCard>
  )
}
