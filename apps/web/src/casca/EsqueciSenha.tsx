import { type FormEvent, useState } from 'react'
import { ApiError, api } from '../cliente/api'
import { useT } from '../comum/i18n'
import { Botao, Campo } from '../primitivas/base'
import { CartaoEntrada, TrioEntrada } from '../primitivas/CartaoEntrada'
import { textoDaEspera } from './senhaEsquecida'

export function EsqueciSenha({ emailInicial, voltar }: { emailInicial: string; voltar: () => void }) {
  const { t } = useT()
  const [email, setEmail] = useState(emailInicial)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const [resposta, setResposta] = useState<{ texto: string; email: boolean } | null>(null)

  const envia = async (e: FormEvent) => {
    e.preventDefault()
    setErro('')
    setOcupado(true)
    try {
      const r = await api.esqueciSenha(email)
      setResposta({ texto: r.texto, email: r.email })
    } catch (x) {
      setErro(x instanceof ApiError && x.espera ? textoDaEspera(x.espera) : (x as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  return (
    <CartaoEntrada
      simples
      passo="esqueci"
      cabecalho={<TrioEntrada grande expressao="heureux" ocupado={ocupado} />}
      fora={t('shell.signIn.tagline')}
    >
      <form className="entrada-form" onSubmit={envia}>
        <h1>{t('shell.signIn.forgot')}</h1>
        {resposta ? (
          <>
            <p className="entrada-suave" role="status">
              {resposta.email ? resposta.texto : t('shell.password.noEmail')}
            </p>
            {resposta.email && <p className="entrada-suave">{t('shell.password.linkValid')}</p>}
          </>
        ) : (
          <>
            <p className="entrada-suave">{t('shell.password.enterEmail')}</p>
            <Campo rotulo={t('shell.signIn.email')}>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoFocus
                autoComplete="email"
              />
            </Campo>
            {erro && (
              <p className="erro-texto" role="alert">
                {erro}
              </p>
            )}
            <Botao tipo="principal" type="submit" disabled={ocupado} className="entrada-botao">
              {t('shell.password.sendLink')}
            </Botao>
          </>
        )}
        <p className="entrada-rodape">
          <button type="button" className="link-botao" onClick={voltar}>
            {t('shell.password.backToSignIn')}
          </button>
        </p>
      </form>
    </CartaoEntrada>
  )
}
