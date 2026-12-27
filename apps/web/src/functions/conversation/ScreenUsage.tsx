import { useState } from 'react'
import { api, type ScreenUsage } from '../../client/api'
import { useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { useLoad } from '../../hooks/load'
import { Icon } from '../../primitives/Icon'

export function UsoDaTela({ machineId, agentId }: { machineId: string; agentId: string }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const agents = useAppState((e) => e.painel?.agentes)
  const [usage, setUsage] = useState<ScreenUsage | null>(null)

  useLoad(
    (alive) =>
      api
        .usoTela(ws, machineId, agentId)
        .then((u) => alive() && setUsage(u))
        .catch(() => alive() && setUsage(null)),
    [ws, machineId, agentId],
    { aCada: 15_000 },
  )

  if (!usage) return null
  const nameOf = (id: string) => agents?.find((a) => a.id === id)?.nome ?? t('chat.screen.anAgent')
  const current = usage.atual
  const other = [
    ...new Set(usage.recentes.filter((u) => u.agenteId !== agentId).map((u) => nameOf(u.agenteId))),
  ]
  if (!current && other.length === 0) return null
  return (
    <div className="uso-tela">
      {current && (
        <p className="uso-tela-etiqueta pequeno" role="status">
          <Icon name="agente" size={14} />
          <span>
            {t('chat.screen.using', { nome: nameOf(current.agenteId) })}
            {current.conversaTitulo ? ` · ${current.conversaTitulo}` : ''}
          </span>
        </p>
      )}
      {other.length > 0 && (
        <p className="uso-tela-aviso papel-texto-atencao pequeno">
          <Icon name="aviso" size={14} />
          <span>{t('chat.screen.othersUsed', { nomes: other.join(', ') })}</span>
        </p>
      )}
    </div>
  )
}
