import type { Agente, Maquina, Workspace } from '@broto/tipos'
import { useState } from 'react'
import { quando } from '../primitivas/base'
import { Icone } from '../primitivas/Icone'
import { t, useT } from './i18n'

export const maquinaDoAgente = (
  agente: Pick<Agente, 'maquinaId'>,
  workspace: Pick<Workspace, 'ajustes'> | undefined,
): string | null => agente.maquinaId ?? workspace?.ajustes.maquinaPadraoId ?? null

export const TIPOS: {
  tipo: Maquina['tipo']
  titulo: string
  texto: string
  icone: string
  emBreve?: boolean
}[] = [
  {
    tipo: 'servidor',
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
    tipo: 'conectada',
    get titulo() {
      return t('common.machines.connected.title')
    },
    get texto() {
      return t('common.machines.connected.text')
    },
    icone: 'tomada',
  },
  {
    tipo: 'nuvem',
    get titulo() {
      return t('common.machines.cloud.title')
    },
    get texto() {
      return t('common.machines.cloud.text')
    },
    icone: 'ia',
  },
]

export const NOME_TIPO: Record<Maquina['tipo'], string> = {
  get servidor() {
    return t('common.machines.kind.server')
  },
  get docker() {
    return t('common.machines.kind.docker')
  },
  get conectada() {
    return t('common.machines.kind.connected')
  },
  get nuvem() {
    return t('common.machines.kind.cloud')
  },
}

export function EstadoMaquina({ m }: { m: Maquina }) {
  const { t } = useT()
  const papel =
    m.estado === 'ligada'
      ? 'pronto'
      : m.estado === 'erro'
        ? 'erro'
        : m.estado === 'nova'
          ? 'atencao'
          : 'neutro'
  const texto =
    m.estado === 'ligada'
      ? t('common.machines.on')
      : m.estado === 'nova'
        ? m.tipo === 'nuvem'
          ? t('common.machines.creating')
          : t('common.machines.waiting')
        : m.estado === 'erro'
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
