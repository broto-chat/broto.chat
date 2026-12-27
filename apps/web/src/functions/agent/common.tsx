import type { Agent as Ag } from '@broto/types'
import { useState } from 'react'
import { api } from '../../client/api'
import { useAppState } from '../../client/store'
import { useT } from '../../common/i18n'

export function Save({ saving, saved, error }: { saving: boolean; saved: boolean; error: string }) {
  const { t } = useT()
  if (error) return <span className="erro-texto">{error}</span>
  if (saving) return <span className="discreto">{t('agent.save.saving')}</span>
  if (saved) return <span className="papel-texto-pronto">{t('agent.save.saved')}</span>
  return null
}

export function useSave(agent: Ag) {
  const ws = useAppState((e) => e.ws) as string
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const save = async (d: Partial<Ag>) => {
    setSaving(true)
    setError('')
    setSaved(false)
    try {
      await api.mudaAgente(ws, agent.id, d)
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }
  return { salva: save, estado: { saving, saved, error } }
}
