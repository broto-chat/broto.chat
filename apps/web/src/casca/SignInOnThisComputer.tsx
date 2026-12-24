import { useState } from 'react'
import { api } from '../cliente/api'
import { useT } from '../comum/i18n'
import { useLoad } from '../ganchos/load'
import { Button } from '../primitivas/base'

type Account = Awaited<ReturnType<typeof api.conta>>

interface InputBridge {
  entradaLocal?: { bilhete: () => Promise<string | null> }
}
export const requestTicket = (): (() => Promise<string | null>) | null =>
  (window as unknown as { brotoApp?: InputBridge }).brotoApp?.entradaLocal?.bilhete ?? null

export function SignInOnThisComputerButton({
  ocupado,
  erro,
  aoClicar,
}: {
  ocupado: boolean
  erro: string
  aoClicar: () => void
}) {
  const { t } = useT()
  return (
    <div className="entrar-local">
      <p className="entrada-ou">{t('shell.signIn.or')}</p>
      <Button tipo="secundario" icone="computador" onClick={aoClicar} disabled={ocupado}>
        {ocupado ? t('shell.signIn.signingIn') : t('shell.signIn.thisComputer')}
      </Button>
      {erro && (
        <p className="erro-texto" role="alert">
          {erro}
        </p>
      )}
    </div>
  )
}

export function SignInOnThisComputer({ aoEntrar }: { aoEntrar: (account: Account) => void }) {
  const { t } = useT()
  const [available, setAvailable] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useLoad((alive) => {
    if (!requestTicket()) return
    api
      .entradaLocalDisponivel()
      .then((r) => alive() && setAvailable(r.disponivel))
      .catch(() => alive() && setAvailable(false))
  }, [])

  if (!available) return null
  const enter = async () => {
    const ticket = requestTicket()
    if (!ticket) return
    setError('')
    setBusy(true)
    try {
      const b = await ticket()
      if (!b) throw new Error(t('shell.signIn.noTicket'))
      aoEntrar(await api.entraNesteComputador(b))
    } catch (x) {
      setError((x as Error).message || t('shell.signIn.failed'))
      setBusy(false)
    }
  }
  return <SignInOnThisComputerButton ocupado={busy} erro={error} aoClicar={enter} />
}
