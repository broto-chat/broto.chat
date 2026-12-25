import { useT } from '../common/i18n'
import { Button } from '../primitives/base'
import { InputCard, TrioInput } from '../primitives/InputCard'

export function OtherEmailInvite({
  email,
  onSignOut,
  onHome,
}: {
  email: string
  onSignOut: () => void
  onHome: () => void
}) {
  const { t } = useT()
  return (
    <InputCard
      simples
      passo="other-email"
      cabecalho={<TrioInput grande expressao="curieux" />}
      fora={t('shell.signIn.tagline')}
    >
      <div className="entrada-form">
        <p className="entrada-sobretitulo">{t('shell.app.inviteOtherEmailLabel')}</p>
        <h1>{t('shell.app.inviteOtherEmailTitle')}</h1>
        <p className="entrada-suave">{t('shell.app.inviteOtherEmail', { email })}</p>
        <Button tipo="principal" type="button" className="entrada-botao" onClick={onSignOut}>
          {t('shell.app.signOut')}
        </Button>
        <p className="entrada-rodape">
          <button type="button" className="link-botao" onClick={onHome}>
            {t('shell.app.goHome')}
          </button>
        </p>
      </div>
    </InputCard>
  )
}
