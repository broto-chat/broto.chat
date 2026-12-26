import type { AppBridge, MacPermission } from '@broto/types'
import { useState } from 'react'
import { useAppState } from '../client/store'
import { useT } from '../common/i18n'
import { useNotices } from '../hooks/notices'
import { Modal } from '../primitives/Modal'
import { noticesNotify } from '../primitives/Notices'

const SNOOZE_MS = 10 * 60_000

const appBridge = () => (window as unknown as { brotoApp?: AppBridge }).brotoApp?.computador

export interface PermissionRequest {
  permissao: MacPermission
  agenteId: string
  comando: string
}

const snoozedUntil = new Map<MacPermission, number>()

async function onThisComputer(machineId: string) {
  const state = await appBridge()?.estado()
  return Boolean(state?.maquinas.some((m) => m.maquinaId === machineId))
}

async function allowed(permissao: MacPermission) {
  const state = await appBridge()?.estado()
  return state?.permissoes.find((p) => p.id === permissao)?.estado === 'sim'
}

export function MachinePermission() {
  const [request, setRequest] = useState<PermissionRequest | null>(null)
  useNotices((a) => {
    if (a.tipo !== 'permissao_maquina' || request) return
    if ((snoozedUntil.get(a.permissao) ?? 0) > Date.now()) return
    void onThisComputer(a.maquinaId).then((mine) => {
      if (mine) setRequest({ permissao: a.permissao, agenteId: a.agenteId, comando: a.comando })
    })
  })
  if (!request) return null
  return (
    <MachinePermissionCard
      pedido={request}
      liberar={() => appBridge()?.pedePermissao(request.permissao)}
      conferir={() => allowed(request.permissao)}
      fecha={(adiar) => {
        if (adiar) snoozedUntil.set(request.permissao, Date.now() + SNOOZE_MS)
        setRequest(null)
      }}
    />
  )
}

export function MachinePermissionCard({
  pedido,
  liberar,
  conferir,
  fecha,
}: {
  pedido: PermissionRequest
  liberar: () => void
  conferir: () => Promise<boolean>
  fecha: (adiar: boolean) => void
}) {
  const { t } = useT()
  const agentName = useAppState((s) => s.painel?.agentes.find((x) => x.id === pedido.agenteId)?.nome)
  const [stillMissing, setStillMissing] = useState(false)
  const name = t(
    pedido.permissao === 'tela' ? 'shell.machinePermission.screen' : 'shell.machinePermission.accessibility',
  )
  const check = async () => {
    if (await conferir()) {
      noticesNotify(t('shell.machinePermission.done', { permission: name }))
      fecha(false)
    } else setStillMissing(true)
  }
  return (
    <Modal
      titulo={t('shell.machinePermission.title', { permission: name })}
      texto={t(
        pedido.permissao === 'tela'
          ? 'shell.machinePermission.whyScreen'
          : 'shell.machinePermission.whyAccessibility',
      )}
      fecha={() => fecha(true)}
      rodape={
        <>
          <button type="button" className="botao botao-secundario" onClick={() => fecha(true)}>
            {t('shell.machinePermission.notNow')}
          </button>
          <button type="button" className="botao botao-principal" onClick={check}>
            {t('shell.machinePermission.allowed')}
          </button>
        </>
      }
    >
      <p className="discreto pequeno">
        {t('shell.machinePermission.requestedBy', {
          agent: agentName ?? t('shell.machinePermission.anAgent'),
        })}{' '}
        <code>{pedido.comando}</code>
      </p>
      <button type="button" className="botao botao-secundario" onClick={liberar}>
        {t('shell.machinePermission.howTo')}
      </button>
      {stillMissing && (
        <p className="pequeno">{t('shell.machinePermission.stillMissing', { permission: name })}</p>
      )}
    </Modal>
  )
}
