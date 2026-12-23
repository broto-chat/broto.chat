import type { Agente as Ag } from '@broto/tipos'
import { useState } from 'react'
import { api } from '../../cliente/api'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'

export function Salvar({ salvando, salvo, erro }: { salvando: boolean; salvo: boolean; erro: string }) {
  const { t } = useT()
  if (erro) return <span className="erro-texto">{erro}</span>
  if (salvando) return <span className="discreto">{t('agent.save.saving')}</span>
  if (salvo) return <span className="papel-texto-pronto">{t('agent.save.saved')}</span>
  return null
}

export function useSalva(agente: Ag) {
  const ws = useEstado((e) => e.ws) as string
  const [salvando, setSalvando] = useState(false)
  const [salvo, setSalvo] = useState(false)
  const [erro, setErro] = useState('')
  const salva = async (d: Partial<Ag>) => {
    setSalvando(true)
    setErro('')
    setSalvo(false)
    try {
      await api.mudaAgente(ws, agente.id, d)
      setSalvo(true)
      setTimeout(() => setSalvo(false), 2000)
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setSalvando(false)
    }
  }
  return { salva, estado: { salvando, salvo, erro } }
}
