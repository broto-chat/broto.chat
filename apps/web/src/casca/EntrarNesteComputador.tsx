import { useState } from 'react'
import { api } from '../cliente/api'
import { useT } from '../comum/i18n'
import { useCarrega } from '../ganchos/carga'
import { Botao } from '../primitivas/base'

type Conta = Awaited<ReturnType<typeof api.conta>>

interface PonteEntrada {
  entradaLocal?: { bilhete: () => Promise<string | null> }
}
export const pedeBilhete = (): (() => Promise<string | null>) | null =>
  (window as unknown as { brotoApp?: PonteEntrada }).brotoApp?.entradaLocal?.bilhete ?? null

export function BotaoEntrarNesteComputador({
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
      <Botao tipo="secundario" icone="computador" onClick={aoClicar} disabled={ocupado}>
        {ocupado ? t('shell.signIn.signingIn') : t('shell.signIn.thisComputer')}
      </Botao>
      {erro && (
        <p className="erro-texto" role="alert">
          {erro}
        </p>
      )}
    </div>
  )
}

export function EntrarNesteComputador({ aoEntrar }: { aoEntrar: (conta: Conta) => void }) {
  const { t } = useT()
  const [disponivel, setDisponivel] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')

  useCarrega((vivo) => {
    if (!pedeBilhete()) return
    api
      .entradaLocalDisponivel()
      .then((r) => vivo() && setDisponivel(r.disponivel))
      .catch(() => vivo() && setDisponivel(false))
  }, [])

  if (!disponivel) return null
  const entra = async () => {
    const bilhete = pedeBilhete()
    if (!bilhete) return
    setErro('')
    setOcupado(true)
    try {
      const b = await bilhete()
      if (!b) throw new Error(t('shell.signIn.noTicket'))
      aoEntrar(await api.entraNesteComputador(b))
    } catch (x) {
      setErro((x as Error).message || t('shell.signIn.failed'))
      setOcupado(false)
    }
  }
  return <BotaoEntrarNesteComputador ocupado={ocupado} erro={erro} aoClicar={entra} />
}
