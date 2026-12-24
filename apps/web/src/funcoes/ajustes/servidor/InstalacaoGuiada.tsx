import { useState } from 'react'
import { useT } from '../../../comum/i18n'
import { Button, Field } from '../../../primitivas/base'
import { Line } from '../../../primitivas/Line'
import { comandoDeInstalacao, dominioValido, limpaDominio, type ModoInstalacao } from './instalacao'

export function InstalacaoGuiada() {
  const { t } = useT()
  const [modo, setModo] = useState<ModoInstalacao>('dominio')
  const [dominio, setDominio] = useState('')
  const [copiado, setCopiado] = useState(false)
  const comando = comandoDeInstalacao(modo, dominio)
  const errado = modo === 'dominio' && dominio.trim() !== '' && !dominioValido(limpaDominio(dominio))
  return (
    <section className="grupo-ajustes" id="instalar-servidor">
      <h3>{t('settings.server.install.title')}</h3>
      <div className="lista-ajustes">
        <Line titulo={t('settings.server.install.how')} texto={t('settings.server.install.howHint')}>
          <span className="linha" role="radiogroup" aria-label={t('settings.server.install.how')}>
            <Button
              pequeno
              tipo={modo === 'dominio' ? 'principal' : undefined}
              role="radio"
              aria-checked={modo === 'dominio'}
              onClick={() => setModo('dominio')}
            >
              {t('settings.server.install.domain')}
            </Button>
            <Button
              pequeno
              tipo={modo === 'tailscale' ? 'principal' : undefined}
              role="radio"
              aria-checked={modo === 'tailscale'}
              onClick={() => setModo('tailscale')}
            >
              {'Tailscale'}
            </Button>
          </span>
        </Line>
        {modo === 'dominio' && (
          <Field rotulo={t('settings.server.install.domain')} dica={t('settings.server.install.domainHint')}>
            <input
              value={dominio}
              onChange={(e) => setDominio(e.target.value)}
              placeholder={t('settings.server.install.domainPlaceholder')}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={errado || undefined}
              aria-describedby={errado ? 'instalacao-erro' : undefined}
            />
            {errado && (
              <span id="instalacao-erro" role="alert" className="erro-texto">
                {t('settings.server.install.domainError')}
              </span>
            )}
          </Field>
        )}
        {comando && (
          <Line titulo={t('settings.server.install.run')} texto={t('settings.server.install.runHint')}>
            <div className="comando-maquina">
              <code>{comando}</code>
              <button
                type="button"
                className="link-botao"
                onClick={() =>
                  navigator.clipboard?.writeText(comando).then(() => {
                    setCopiado(true)
                    setTimeout(() => setCopiado(false), 1400)
                  })
                }
              >
                {copiado ? t('settings.server.copied') : t('settings.server.copy')}
              </button>
            </div>
          </Line>
        )}
      </div>
    </section>
  )
}
