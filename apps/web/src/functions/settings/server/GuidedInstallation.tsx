import { useState } from 'react'
import { useT } from '../../../common/i18n'
import { Button, Field } from '../../../primitives/base'
import { Line } from '../../../primitives/Line'
import { clearDomain, type InstallationMode, installationCommand, validDomain } from './installation'

export function GuidedInstallation({ withoutTitle = false }: { withoutTitle?: boolean }) {
  const { t } = useT()
  const [mode, setMode] = useState<InstallationMode>('dominio')
  const [domain, setDomain] = useState('')
  const [copied, setCopied] = useState(false)
  const command = installationCommand(mode, domain)
  const wrong = mode === 'dominio' && domain.trim() !== '' && !validDomain(clearDomain(domain))
  return (
    <section className="grupo-ajustes" id="instalar-servidor">
      {!withoutTitle && <h3>{t('settings.server.install.title')}</h3>}
      <div className="lista-ajustes">
        <Line title={t('settings.server.install.how')} text={t('settings.server.install.howHint')}>
          <span className="linha" role="radiogroup" aria-label={t('settings.server.install.how')}>
            <Button
              pequeno
              tipo={mode === 'dominio' ? 'principal' : undefined}
              role="radio"
              aria-checked={mode === 'dominio'}
              onClick={() => setMode('dominio')}
            >
              {t('settings.server.install.domain')}
            </Button>
            <Button
              pequeno
              tipo={mode === 'tailscale' ? 'principal' : undefined}
              role="radio"
              aria-checked={mode === 'tailscale'}
              onClick={() => setMode('tailscale')}
            >
              {'Tailscale'}
            </Button>
          </span>
        </Line>
        {mode === 'dominio' && (
          <Field label={t('settings.server.install.domain')} hint={t('settings.server.install.domainHint')}>
            <input
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              placeholder={t('settings.server.install.domainPlaceholder')}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={wrong || undefined}
              aria-describedby={wrong ? 'instalacao-erro' : undefined}
            />
            {wrong && (
              <span id="instalacao-erro" role="alert" className="erro-texto">
                {t('settings.server.install.domainError')}
              </span>
            )}
          </Field>
        )}
        {command && (
          <Line title={t('settings.server.install.run')} text={t('settings.server.install.runHint')}>
            <div className="comando-maquina">
              <code>{command}</code>
              <button
                type="button"
                className="link-botao"
                onClick={() =>
                  navigator.clipboard?.writeText(command).then(() => {
                    setCopied(true)
                    setTimeout(() => setCopied(false), 1400)
                  })
                }
              >
                {copied ? t('settings.server.copied') : t('settings.server.copy')}
              </button>
            </div>
          </Line>
        )}
      </div>
    </section>
  )
}
