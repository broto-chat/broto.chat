import type { Agent, Machine, Workspace } from '@broto/types'
import { useState } from 'react'
import { when } from '../primitives/base'
import { Icon } from '../primitives/Icon'
import { t, useT } from './i18n'

export const agentMachine = (
  agent: Pick<Agent, 'maquinaId'>,
  workspace: Pick<Workspace, 'ajustes'> | undefined,
): string | null => agent.maquinaId ?? workspace?.ajustes.maquinaPadraoId ?? null

export const hasMachine = (
  agent: Pick<Agent, 'maquinaId'>,
  workspace: Pick<Workspace, 'ajustes'> | undefined,
  machines: Pick<Machine, 'id'>[],
): boolean => machines.some((m) => m.id === agentMachine(agent, workspace))

export const TYPES: {
  tipo: Machine['tipo']
  titulo: string
  texto: string
  icone: string
  emBreve?: boolean
}[] = [
  {
    tipo: 'server',
    get titulo() {
      return t('common.machines.server.title')
    },
    get texto() {
      return t('common.machines.server.text')
    },
    icone: 'computador',
  },
  {
    tipo: 'docker',
    get titulo() {
      return t('common.machines.docker.title')
    },
    get texto() {
      return t('common.machines.docker.text')
    },
    icone: 'pilha',
  },
  {
    tipo: 'connected',
    get titulo() {
      return t('common.machines.connected.title')
    },
    get texto() {
      return t('common.machines.connected.text')
    },
    icone: 'tomada',
  },
  {
    tipo: 'cloud',
    get titulo() {
      return t('common.machines.cloud.title')
    },
    get texto() {
      return t('common.machines.cloud.text')
    },
    icone: 'ia',
  },
]

export const TYPE_NAME: Record<Machine['tipo'], string> = {
  get server() {
    return t('common.machines.kind.server')
  },
  get docker() {
    return t('common.machines.kind.docker')
  },
  get connected() {
    return t('common.machines.kind.connected')
  },
  get cloud() {
    return t('common.machines.kind.cloud')
  },
}

export function MachineState({ m }: { m: Machine }) {
  const { t } = useT()
  const role =
    m.estado === 'connected'
      ? 'pronto'
      : m.estado === 'error'
        ? 'erro'
        : m.estado === 'new'
          ? 'atencao'
          : 'neutro'
  const text =
    m.estado === 'connected'
      ? t('common.machines.on')
      : m.estado === 'new'
        ? m.tipo === 'cloud'
          ? t('common.machines.creating')
          : t('common.machines.waiting')
        : m.estado === 'error'
          ? (m.erro ?? t('common.machines.error'))
          : `${t('common.machines.off')}${m.ultimoSinal ? ` ${when(m.ultimoSinal)}` : ''}`
  return (
    <span className={`estado-maquina papel-texto-${role}`}>
      <span className="ponto-selo" /> {text}
    </span>
  )
}

export function Command({ comando }: { comando: string }) {
  const { t } = useT()
  const [copied, setCopied] = useState(false)
  return (
    <div className="comando-maquina">
      <code>{comando}</code>
      <button
        type="button"
        className="botao-icone"
        aria-label={t('common.machines.copyCommand')}
        onClick={() =>
          navigator.clipboard?.writeText(comando).then(() => {
            setCopied(true)
            setTimeout(() => setCopied(false), 1400)
          })
        }
      >
        <Icon nome={copied ? 'ok' : 'copiar'} tamanho={15} />
      </button>
    </div>
  )
}
