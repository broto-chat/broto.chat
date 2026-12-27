import { type ReactNode, useState } from 'react'
import { codex } from '../../../client/codex'
import { useT } from '../../../common/i18n'
import { Button } from '../../../primitives/base'
import { noticesNotify } from '../../../primitives/Notices'

export function InstallCodex({
  ws,
  can,
  logo,
  onReady: pronto,
}: {
  ws: string
  can: boolean
  logo: ReactNode
  onReady: () => void
}) {
  const { t } = useT()
  const [installing, setInstalling] = useState(false)
  const install = async () => {
    setInstalling(true)
    try {
      const r = await codex.instala(ws)
      if (r.instalado) {
        noticesNotify(t('settings.ai.codex.installed'))
        pronto()
      }
    } catch (e) {
      noticesNotify((e as Error).message, { erro: true })
    } finally {
      setInstalling(false)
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
              {installing ? t('settings.ai.codex.installingHint') : t('settings.ai.codex.notInstalled')}
            </span>
          </span>
          {can && (
            <Button pequeno disabled={installing} onClick={install}>
              {installing ? (
                <>
                  <span className="girando pequeno" aria-hidden="true" /> {t('settings.ai.codex.installing')}
                </>
              ) : (
                t('settings.ai.codex.install')
              )}
            </Button>
          )}
        </li>
      </ul>
    </section>
  )
}
