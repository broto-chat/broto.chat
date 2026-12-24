import type { Agent, Machine, Workspace } from '@broto/types'
import { useState } from 'react'
import { quando } from '../primitivas/base'
import { Icone, type NomeIcone } from '../primitivas/Icone'
import { t, useT } from './i18n'

export const maquinaDoAgente = (
  agente: Pick<Agent, 'maquinaId'>,
  workspace: Pick<Workspace, 'ajustes'> | undefined,
): string | null => agente.maquinaId ?? workspace?.ajustes.maquinaPadraoId ?? null

export const TIPOS: {
  tipo: Machine['tipo']
  titulo: string
  texto: string
  icone: NomeIcone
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

export const NOME_TIPO: Record<Machine['tipo'], string> = {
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

export function EstadoMaquina({ m }: { m: Machine }) {
  const { t } = useT()
  const papel =
    m.estado === 'connected'
      ? 'pronto'
      : m.estado === 'error'
        ? 'erro'
        : m.estado === 'new'
          ? 'atencao'
          : 'neutro'
  const texto =
    m.estado === 'connected'
      ? t('common.machines.on')
      : m.estado === 'new'
        ? m.tipo === 'cloud'
          ? t('common.machines.creating')
          : t('common.machines.waiting')
        : m.estado === 'error'
          ? (m.erro ?? t('common.machines.error'))
          : `${t('common.machines.off')}${m.ultimoSinal ? ` ${quando(m.ultimoSinal)}` : ''}`
  return (
    <span className={`estado-maquina papel-texto-${papel}`}>
      <span className="ponto-selo" /> {texto}
    </span>
  )
}

export function Comando({ comando }: { comando: string }) {
  const { t } = useT()
  const [copiado, setCopiado] = useState(false)
  return (
    <div className="comando-maquina">
      <code>{comando}</code>
      <button
        type="button"
        className="botao-icone"
        aria-label={t('common.machines.copyCommand')}
        onClick={() =>
          navigator.clipboard?.writeText(comando).then(() => {
            setCopiado(true)
            setTimeout(() => setCopiado(false), 1400)
          })
        }
      >
        <Icone nome={copiado ? 'ok' : 'copiar'} tamanho={15} />
      </button>
    </div>
  )
}
