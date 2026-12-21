import { type ReactNode, useState } from 'react'
import { codex } from '../../../cliente/codex'
import { useT } from '../../../comum/i18n'
import { avisa } from '../../../primitivas/Avisos'
import { Botao } from '../../../primitivas/base'

export function InstalaCodex({
  ws,
  pode,
  logo,
  pronto,
}: {
  ws: string
  pode: boolean
  logo: ReactNode
  pronto: () => void
}) {
  const { t } = useT()
  const [instalando, setInstalando] = useState(false)
  const instala = async () => {
    setInstalando(true)
    try {
      const r = await codex.instala(ws)
      if (r.instalado) {
        avisa(t('settings.ai.codex.installed'))
        pronto()
      }
    } catch (e) {
      avisa((e as Error).message, { erro: true })
    } finally {
      setInstalando(false)
    }
  }
  return (
    <section className="grupo-apps">
      <h3>{t('settings.ai.codex.title')}</h3>
      <ul className="lista-apps">
        <li className="linha-conta">
          {logo}
          <span className="item-textos">
            <span className="item-nome">{'Codex'}</span>
            <span className="item-sub">
              {instalando ? t('settings.ai.codex.installingHint') : t('settings.ai.codex.notInstalled')}
            </span>
          </span>
          {pode && (
            <Botao pequeno disabled={instalando} onClick={instala}>
              {instalando ? (
                <>
                  <span className="girando pequeno" aria-hidden="true" /> {t('settings.ai.codex.installing')}
                </>
              ) : (
                t('settings.ai.codex.install')
              )}
            </Botao>
          )}
        </li>
      </ul>
    </section>
  )
}
