import type { ClaudeCodeVersion as Versao } from '@broto/types/versions'
import { type ReactNode, useState } from 'react'
import { claudeCode } from '../../../cliente/claudeCode'
import { codex } from '../../../cliente/codex'
import { t as tg, useT } from '../../../comum/i18n'
import { useLoad } from '../../../ganchos/load'
import { Button } from '../../../primitivas/base'
import { noticesNotify } from '../../../primitivas/Notices'

export function versionText(v: Versao, bin = 'claude'): string {
  if (!v.instalada) return tg('settings.ai.version.unreadable', { bin })
  if (v.atrasada)
    return tg('settings.ai.version.outdated', { instalada: v.instalada, maisNova: v.maisNova ?? '' })
  if (!v.maisNova) return tg('settings.ai.version.plain', { instalada: v.instalada })
  return tg('settings.ai.version.latest', { instalada: v.instalada })
}

export function ClaudeCodeVersion({
  ws,
  pode,
  logo,
  programa = 'claude',
}: {
  ws: string
  pode: boolean
  logo: ReactNode
  programa?: 'claude' | 'codex'
}) {
  const { t } = useT()
  const client = programa === 'codex' ? codex : claudeCode
  const name = programa === 'codex' ? 'Codex' : 'Claude Code'
  const [v, setV] = useState<Versao | null>(null)
  const [updating, setUpdating] = useState(false)
  useLoad(
    (alive) =>
      client
        .versao(ws)
        .then((r) => alive() && setV(r))
        .catch(() => {}),
    [ws, programa],
  )
  if (!v) return null
  const update = async () => {
    setUpdating(true)
    try {
      const r = await client.atualiza(ws)
      setV(r)
      noticesNotify(
        r.instalada
          ? t('settings.ai.version.nowAt', { nome: name, versao: r.instalada })
          : t('settings.ai.version.updated', { nome: name }),
      )
    } catch (e) {
      noticesNotify((e as Error).message, { erro: true })
    } finally {
      setUpdating(false)
    }
  }
  return (
    <section className="grupo-apps">
      <h3>{t('settings.ai.version.onThisServer', { nome: name })}</h3>
      <ul className="lista-apps">
        <li className="linha-conta">
          {logo}
          <span className="item-textos">
            <span className="item-nome">
              {name}{' '}
              {v.atrasada && (
                <span className="etiqueta papel-atencao">{t('settings.ai.version.available')}</span>
              )}
            </span>
            <span className="item-sub">{versionText(v, programa)}</span>
          </span>
          {v.atrasada && pode && (
            <Button pequeno disabled={updating} onClick={update}>
              {updating ? t('settings.ai.version.updating') : t('settings.ai.version.update')}
            </Button>
          )}
        </li>
      </ul>
    </section>
  )
}
