import { useRef, useState } from 'react'
import { api, ErroApi } from '../cliente/api'
import { vai } from '../cliente/rota'
import { muda } from '../cliente/store'
import { t, useT } from '../comum/i18n'
import { bilheteDoHash, perguntaDoPareamento } from '../comum/parear'
import { useCarrega } from '../ganchos/carga'
import { useVoltaNoEndereco } from '../ganchos/endereco'
import { Botao } from '../primitivas/base'
import { CartaoEntrada, TrioEntrada } from '../primitivas/CartaoEntrada'
import { textoDaEspera } from './senhaEsquecida'

type Fase =
  | { tipo: 'olhando' }
  | { tipo: 'pergunta'; nome: string; dispositivo: string }
  | { tipo: 'entrando'; nome: string; dispositivo: string }
  | { tipo: 'erro'; texto: string }

export function ParearCelular() {
  const { t } = useT()
  const [bilhete] = useState(() => bilheteDoHash(location.hash))
  const [fase, setFase] = useState<Fase>(
    bilhete ? { tipo: 'olhando' } : { tipo: 'erro', texto: t('shell.pair.invalid') },
  )
  const olhou = useRef(false)

  useVoltaNoEndereco(({ hash }) => Boolean(hash))
  useCarrega(() => {
    if (!bilhete || olhou.current) return
    olhou.current = true
    api
      .veParearCelular(bilhete)
      .then((v) => setFase({ tipo: 'pergunta', nome: v.nome, dispositivo: v.dispositivo }))
      .catch((x) => setFase({ tipo: 'erro', texto: textoDeErro(x) }))
  }, [bilhete])

  function entra() {
    if (!bilhete || fase.tipo !== 'pergunta') return
    const { nome, dispositivo } = fase
    setFase({ tipo: 'entrando', nome, dispositivo })
    api
      .entraParearCelular(bilhete)
      .then((conta) => {
        muda(() => ({ conta }))
        vai('/', true)
      })
      .catch((x) => setFase({ tipo: 'erro', texto: textoDeErro(x) }))
  }

  const mostra = fase.tipo === 'pergunta' || fase.tipo === 'entrando' ? fase : null
  const pergunta = mostra ? perguntaDoPareamento(mostra.nome, mostra.dispositivo) : null

  return (
    <CartaoEntrada
      passo="parear"
      cabecalho={
        <TrioEntrada expressao="heureux" ocupado={fase.tipo === 'olhando' || fase.tipo === 'entrando'} />
      }
      fora={t('shell.signIn.tagline')}
    >
      <div className="entrada-form">
        {fase.tipo === 'olhando' && (
          <>
            <h1>{t('shell.pair.checking')}</h1>
            <p className="entrada-suave" role="status">
              {t('shell.pair.moment')}
            </p>
          </>
        )}
        {pergunta && (
          <>
            <h1>{pergunta.titulo}</h1>
            <p className="entrada-suave">{pergunta.detalhe}</p>
            <Botao
              tipo="principal"
              type="button"
              className="entrada-botao"
              disabled={fase.tipo === 'entrando'}
              onClick={entra}
            >
              {fase.tipo === 'entrando' ? t('shell.signIn.signingIn') : t('shell.signIn.submit')}
            </Botao>
            <Botao
              type="button"
              className="entrada-botao"
              disabled={fase.tipo === 'entrando'}
              onClick={() => vai('/', true)}
            >
              {t('shell.pair.cancel')}
            </Botao>
          </>
        )}
        {fase.tipo === 'erro' && (
          <>
            <h1>{t('shell.pair.failed')}</h1>
            <p className="entrada-suave" role="alert">
              {fase.texto}
            </p>
            <Botao tipo="principal" type="button" className="entrada-botao" onClick={() => vai('/', true)}>
              {t('shell.pair.withPassword')}
            </Botao>
          </>
        )}
      </div>
    </CartaoEntrada>
  )
}

function textoDeErro(x: unknown): string {
  return x instanceof ErroApi && x.espera ? textoDaEspera(x.espera) : t('shell.pair.expired')
}
