import { useState } from 'react'
import { api } from '../client/api'
import { useAppState } from '../client/store'

export function useAskAgain(runId: string | undefined) {
  const ws = useAppState((e) => e.ws)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState(false)
  const askAgain = async () => {
    if (!ws || !runId) return
    setSending(true)
    setError(false)
    try {
      await api.pedeDeNovo(ws, runId)
    } catch {
      setError(true)
    } finally {
      setSending(false)
    }
  }
  return { sending, error, askAgain }
}
