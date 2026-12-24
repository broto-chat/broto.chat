import { screenLocale } from '@broto/types'
import { useState } from 'react'
import { api } from '../../cliente/api'
import { useT } from '../../comum/i18n'
import { useLoad } from '../../ganchos/load'
import { Button } from '../../primitivas/base'
import { Icon } from '../../primitivas/Icon'
import { Line } from '../../primitivas/Line'
import { appBridge } from './Computer'

const onlyHere = (url: string) =>
  /^https?:\/\/(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(url)

export function ClaudeSection() {
  const { t } = useT()
  const [open, setPublic] = useState(location.origin)
  const [address, setAddress] = useState('')
  const [copied, setCopied] = useState('')
  const [error, setError] = useState('')
  useLoad(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((j: { publico?: string }) => j.publico && setPublic(j.publico.replace(/\/$/, '')))
      .catch(() => {})
  }, [])
  const generate = async () => {
    setError('')
    try {
      const { token } = await api.criaToken(`Claude ${new Date().toLocaleDateString(screenLocale())}`)
      setAddress(`${open}/api/mcp/person/${token}`)
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const copy = (text: string, which: string) => {
    navigator.clipboard?.writeText(text)
    setCopied(which)
    setTimeout(() => setCopied(''), 1500)
  }
  const local = onlyHere(open)
  const command = `claude mcp add --transport http broto ${address}`
  return (
    <>
      <section className="grupo-ajustes">
        <div className="lista-ajustes">
          {!address ? (
            <Line titulo={t('settings.claude.address.title')} texto={t('settings.claude.address.hint')}>
              <Button tipo="principal" pequeno onClick={generate}>
                {t('settings.claude.address.generate')}
              </Button>
            </Line>
          ) : (
            <div className="linha-ajuste coluna">
              <span className="item-nome">{t('settings.claude.address.title')}</span>
              <div className="comando-copia">
                <code>{address}</code>
                <Button pequeno icone="copiar" onClick={() => copy(address, 'endereco')}>
                  {copied === 'endereco' ? t('settings.claude.copied') : t('settings.claude.copy')}
                </Button>
              </div>
              <span className="item-sub">{t('settings.claude.address.once')}</span>
            </div>
          )}
        </div>
        {error && <p className="erro-texto pequeno">{error}</p>}
      </section>
      {local && (
        <p className="aviso-claude">
          <Icon nome="aviso" tamanho={14} /> {t('settings.claude.localOnly', { publico: open })}{' '}
          {appBridge() ? t('settings.claude.localFixApp') : t('settings.claude.localFixWeb')}{' '}
          {t('settings.claude.localCli')}
        </p>
      )}
      <section className="grupo-ajustes">
        <h3>{t('settings.claude.where.title')}</h3>
        <ol className="passos-claude">
          <li>
            <strong>{t('settings.claude.where.app')}</strong> {t('settings.claude.where.appSteps')}
          </li>
          <li>
            <strong>{t('settings.claude.where.cli')}</strong>
            {address ? (
              <div className="comando-copia">
                <code>{command}</code>
                <Button pequeno icone="copiar" onClick={() => copy(command, 'comando')}>
                  {copied === 'comando' ? t('settings.claude.copied') : t('settings.claude.copy')}
                </Button>
              </div>
            ) : (
              <span className="discreto"> {t('settings.claude.where.cliWait')}</span>
            )}
          </li>
          <li>
            {t('settings.claude.where.ask')} <em>{t('settings.claude.where.askExample')}</em>.
          </li>
        </ol>
        <p className="discreto pequeno">{t('settings.claude.revoke')}</p>
      </section>
    </>
  )
}
