import { type FormEvent, useState } from 'react'
import { ApiError, api } from '../cliente/api'
import { go } from '../cliente/route'
import { useT } from '../comum/i18n'
import { useVoltaNoEndereco } from '../ganchos/endereco'
import { Botao, Campo } from '../primitivas/base'
import { CartaoEntrada, TrioEntrada } from '../primitivas/CartaoEntrada'
import { erroDaSenhaNova, textoDaEspera, tokenDoHash } from './senhaEsquecida'

export function RedefinirSenha() {
  const { t } = useT()
  const [token] = useState(() => tokenDoHash(location.hash))
  const [senha, setSenha] = useState('')
  const [repete, setRepete] = useState('')
  const [erro, setErro] = useState('')
  const [venceu, setVenceu] = useState(false)
  const [feito, setFeito] = useState(false)
  const [ocupado, setOcupado] = useState(false)

  useVoltaNoEndereco(({ hash }) => Boolean(hash))

  const envia = async (e: FormEvent) => {
    e.preventDefault()
    const e1 = erroDaSenhaNova(senha, repete)
    if (e1) return setErro(e1)
    if (!token) return setVenceu(true)
    setErro('')
    setOcupado(true)
    try {
      await api.redefineSenha(token, senha)
      setFeito(true)
    } catch (x) {
      if (x instanceof ApiError && x.espera) setErro(textoDaEspera(x.espera))
      else if (x instanceof ApiError && x.status === 400 && /venceu|usado/i.test(x.message)) setVenceu(true)
      else setErro((x as Error).message)
    } finally {
      setOcupado(false)
    }
  }
  const entrar = () => go('/', true)

  return (
    <CartaoEntrada
      simples
      passo="esqueci"
      cabecalho={<TrioEntrada grande expressao="heureux" ocupado={ocupado} />}
      fora={t('shell.signIn.tagline')}
    >
      <form className="entrada-form" onSubmit={envia}>
        {feito ? (
          <>
            <h1>{t('shell.reset.done.title')}</h1>
            <p className="entrada-suave" role="status">
              {t('shell.reset.done.text')}
            </p>
            <Botao tipo="principal" type="button" className="entrada-botao" onClick={entrar}>
              {t('shell.signIn.submit')}
            </Botao>
          </>
        ) : venceu || !token ? (
          <>
            <h1>{t('shell.reset.expired.title')}</h1>
            <p className="entrada-suave" role="alert">
              {t('shell.reset.expired.text')}
            </p>
            <Botao tipo="principal" type="button" className="entrada-botao" onClick={entrar}>
              {t('shell.reset.expired.action')}
            </Botao>
          </>
        ) : (
          <>
            <h1>{t('shell.reset.title')}</h1>
            <Campo rotulo={t('shell.reset.newPassword')} dica={t('shell.signIn.passwordHint')}>
              <input
                type="password"
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                required
                minLength={8}
                autoFocus
                autoComplete="new-password"
              />
            </Campo>
            <Campo rotulo={t('shell.reset.repeat')}>
              <input
                type="password"
                value={repete}
                onChange={(e) => setRepete(e.target.value)}
                required
                autoComplete="new-password"
              />
            </Campo>
            {erro && (
              <p className="erro-texto" role="alert">
                {erro}
              </p>
            )}
            <Botao tipo="principal" type="submit" disabled={ocupado} className="entrada-botao">
              {t('shell.reset.create')}
            </Botao>
          </>
        )}
      </form>
    </CartaoEntrada>
  )
}
