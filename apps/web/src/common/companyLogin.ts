import type { OwnCompanyLogin } from '@broto/types'
import { useState } from 'react'
import { api } from '../client/api'
import { useLoad } from '../hooks/load'

export function useCompanyLogin(ws: string) {
  const [data, setData] = useState<OwnCompanyLogin | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useLoad(
    (alive) =>
      api
        .companyLogin(ws)
        .then((d) => alive() && setData(d))
        .catch(() => alive() && setFailed(true)),
    [ws, attempt],
  )
  const retry = () => {
    setFailed(false)
    setAttempt((n) => n + 1)
  }
  return { data, failed, retry }
}
