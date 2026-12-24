import { screenLocale } from '@broto/types'
import { useState } from 'react'
import { api } from '../../cliente/api'
import { useT } from '../../comum/i18n'
import { useLoad } from '../../ganchos/load'
import { Button } from '../../primitivas/base'
import { Icon } from '../../primitivas/Icon'
import { Line } from '../../primitivas/Line'
import { ponteDoApp } from './Computador'

const soAqui = (url: string) =>
  /^https?:\/\/(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(url)

export function ClaudeSecao() {
  const { t } = useT()
  const [publico, setPublico] = useState(location.origin)
  const [endereco, setEndereco] = useState('')
  const [copiado, setCopiado] = useState('')
  const [erro, setErro] = useState('')
  useLoad(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((j: { publico?: string }) => j.publico && setPublico(j.publico.replace(/\/$/, '')))
      .catch(() => {})
  }, [])
  const gera = async () => {
    setErro('')
    try {
      const { token } = await api.criaToken(`Claude ${new Date().toLocaleDateString(screenLocale())}`)
      setEndereco(`${publico}/api/mcp/person/${token}`)
    } catch (e) {
      setErro((e as Error).message)
    }
  }
  const copia = (texto: string, qual: string) => {
    navigator.clipboard?.writeText(texto)
    setCopiado(qual)
    setTimeout(() => setCopiado(''), 1500)
  }
  const local = soAqui(publico)
  const comando = `claude mcp add --transport http broto ${endereco}`
  return (
    <>
      <section className="grupo-ajustes">
        <div className="lista-ajustes">
          {!endereco ? (
            <Line titulo={t('settings.claude.address.title')} texto={t('settings.claude.address.hint')}>
              <Button tipo="principal" pequeno onClick={gera}>
                {t('settings.claude.address.generate')}
              </Button>
            </Line>
          ) : (
            <div className="linha-ajuste coluna">
              <span className="item-nome">{t('settings.claude.address.title')}</span>
              <div className="comando-copia">
                <code>{endereco}</code>
                <Button pequeno icone="copiar" onClick={() => copia(endereco, 'endereco')}>
                  {copiado === 'endereco' ? t('settings.claude.copied') : t('settings.claude.copy')}
                </Button>
              </div>
              <span className="item-sub">{t('settings.claude.address.once')}</span>
            </div>
          )}
        </div>
        {erro && <p className="erro-texto pequeno">{erro}</p>}
      </section>
      {local && (
        <p className="aviso-claude">
          <Icon nome="aviso" tamanho={14} /> {t('settings.claude.localOnly', { publico })}{' '}
          {ponteDoApp() ? t('settings.claude.localFixApp') : t('settings.claude.localFixWeb')}{' '}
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
            {endereco ? (
              <div className="comando-copia">
                <code>{comando}</code>
                <Button pequeno icone="copiar" onClick={() => copia(comando, 'comando')}>
                  {copiado === 'comando' ? t('settings.claude.copied') : t('settings.claude.copy')}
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
