import { useRef, useState } from 'react'
import { ApiError, api } from '../cliente/api'
import { go } from '../cliente/route'
import { change } from '../cliente/store'
import { t, useT } from '../comum/i18n'
import { hashTicket, pairingQuestion } from '../comum/pair'
import { useAddressRollback } from '../ganchos/address'
import { useLoad } from '../ganchos/load'
import { Button } from '../primitivas/base'
import { InputCard, TrioInput } from '../primitivas/InputCard'
import { waitText } from './forgottenPassword'

type Phase =
  | { tipo: 'olhando' }
  | { tipo: 'pergunta'; nome: string; dispositivo: string }
  | { tipo: 'entrando'; nome: string; dispositivo: string }
  | { tipo: 'erro'; texto: string }

export function PairPhone() {
  const { t } = useT()
  const [ticket] = useState(() => hashTicket(location.hash))
  const [phase, setPhase] = useState<Phase>(
    ticket ? { tipo: 'olhando' } : { tipo: 'erro', texto: t('shell.pair.invalid') },
  )
  const looked = useRef(false)

  useAddressRollback(({ hash }) => Boolean(hash))
  useLoad(() => {
    if (!ticket || looked.current) return
    looked.current = true
    api
      .veParearCelular(ticket)
      .then((v) => setPhase({ tipo: 'pergunta', nome: v.nome, dispositivo: v.dispositivo }))
      .catch((x) => setPhase({ tipo: 'erro', texto: errorText(x) }))
  }, [ticket])

  function enter() {
    if (!ticket || phase.tipo !== 'pergunta') return
    const { nome, dispositivo } = phase
    setPhase({ tipo: 'entrando', nome, dispositivo })
    api
      .entraParearCelular(ticket)
      .then((account) => {
        change(() => ({ conta: account }))
        go('/', true)
      })
      .catch((x) => setPhase({ tipo: 'erro', texto: errorText(x) }))
  }

  const show = phase.tipo === 'pergunta' || phase.tipo === 'entrando' ? phase : null
  const question = show ? pairingQuestion(show.nome, show.dispositivo) : null

  return (
    <InputCard
      passo="parear"
      cabecalho={
        <TrioInput expressao="heureux" ocupado={phase.tipo === 'olhando' || phase.tipo === 'entrando'} />
      }
      fora={t('shell.signIn.tagline')}
    >
      <div className="entrada-form">
        {phase.tipo === 'olhando' && (
          <>
            <h1>{t('shell.pair.checking')}</h1>
            <p className="entrada-suave" role="status">
              {t('shell.pair.moment')}
            </p>
          </>
        )}
        {question && (
          <>
            <h1>{question.titulo}</h1>
            <p className="entrada-suave">{question.detalhe}</p>
            <Button
              tipo="principal"
              type="button"
              className="entrada-botao"
              disabled={phase.tipo === 'entrando'}
              onClick={enter}
            >
              {phase.tipo === 'entrando' ? t('shell.signIn.signingIn') : t('shell.signIn.submit')}
            </Button>
            <Button
              type="button"
              className="entrada-botao"
              disabled={phase.tipo === 'entrando'}
              onClick={() => go('/', true)}
            >
              {t('shell.pair.cancel')}
            </Button>
          </>
        )}
        {phase.tipo === 'erro' && (
          <>
            <h1>{t('shell.pair.failed')}</h1>
            <p className="entrada-suave" role="alert">
              {phase.texto}
            </p>
            <Button tipo="principal" type="button" className="entrada-botao" onClick={() => go('/', true)}>
              {t('shell.pair.withPassword')}
            </Button>
          </>
        )}
      </div>
    </InputCard>
  )
}

function errorText(x: unknown): string {
  return x instanceof ApiError && x.espera ? waitText(x.espera) : t('shell.pair.expired')
}
