import type { ChatTelegram } from '@broto/types'
import { useCallback, useState } from 'react'
import { api } from '../../../cliente/api'
import { useEstado } from '../../../cliente/store'
import { useT } from '../../../comum/i18n'
import { useCarrega } from '../../../ganchos/carga'
import { Botao, Campo, quando } from '../../../primitivas/base'
import { Escolha } from '../../../primitivas/Escolha'
import { Icone } from '../../../primitivas/Icone'
import { opcaoAgente } from '../../../primitivas/opcoes'

export function TelegramSecao() {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const principal = useEstado((e) => e.painel?.workspace.ajustes.principalId)
  const [estado, setEstado] = useState<{
    bot: { usuario: string } | null
    podeConfigurar: boolean
    chats: ChatTelegram[]
  } | null>(null)
  const [token, setToken] = useState('')
  const [agenteId, setAgenteId] = useState('')
  const [link, setLink] = useState<string | null>(null)
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const ativos = agentes.filter((a) => !a.arquivado)
  const quem = agenteId || principal || ativos[0]?.id || ''

  const carrega = useCallback(() => {
    api
      .telegram(ws)
      .then(setEstado)
      .catch(() => setEstado(null))
  }, [ws])
  useCarrega(carrega, [carrega], { aCada: 5000 })

  const faz = async (f: () => Promise<unknown>) => {
    setErro('')
    setOcupado(true)
    try {
      await f()
      carrega()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  if (!estado) return null
  const nomeDo = (id: string) =>
    agentes.find((a) => a.id === id)?.nome ?? t('settings.apps.telegram.agentFallback')

  return (
    <section className="grupo-apps secao-telegram">
      <div className="linha">
        <h3>{'Telegram'}</h3>
        {estado.bot && <span className="discreto pequeno">@{estado.bot.usuario}</span>}
        <span className="espaco" />
        {estado.bot && estado.podeConfigurar && (
          <Botao pequeno tipo="fantasma" onClick={() => faz(() => api.tiraTelegram(ws))} disabled={ocupado}>
            {t('settings.apps.telegram.removeBot')}
          </Botao>
        )}
      </div>
      {!estado.bot ? (
        estado.podeConfigurar ? (
          <form
            className="telegram-token"
            onSubmit={(e) => {
              e.preventDefault()
              faz(async () => {
                await api.ligaTelegram(ws, token.trim())
                setToken('')
              })
            }}
          >
            <p className="discreto">{t('settings.apps.telegram.setup')}</p>
            <div className="linha">
              <Campo rotulo={t('settings.apps.telegram.tokenLabel')}>
                <input
                  type="password"
                  autoComplete="off"
                  value={token}
                  onChange={(e) => setToken(e.currentTarget.value)}
                  placeholder={'123456789:AA…'}
                />
              </Campo>
              <Botao tipo="principal" type="submit" disabled={!token.trim() || ocupado}>
                {ocupado ? t('settings.apps.telegram.checking') : t('settings.apps.telegram.connectBot')}
              </Botao>
            </div>
          </form>
        ) : (
          <p className="discreto">{t('settings.apps.telegram.askAdmin')}</p>
        )
      ) : (
        <>
          <div className="linha telegram-ligar">
            <span className="discreto">{t('settings.apps.telegram.talkTo')}</span>
            <Escolha
              rotulo={t('settings.apps.telegram.agent')}
              valor={quem}
              opcoes={ativos.map((a) => opcaoAgente(a))}
              muda={setAgenteId}
              tamanho="p"
            />
            <Botao
              pequeno
              icone="link"
              disabled={!quem || ocupado}
              onClick={() =>
                faz(async () => {
                  const r = await api.linkTelegram(ws, quem)
                  setLink(r.link)
                  try {
                    window.open(r.link, '_blank', 'noopener')
                  } catch {}
                })
              }
            >
              {t('settings.apps.telegram.connectMine')}
            </Botao>
          </div>
          {link && (
            <p className="discreto pequeno">
              {t('settings.apps.telegram.linkBefore')}{' '}
              <a href={link} target="_blank" rel="noreferrer">
                {t('settings.apps.telegram.linkText')}
              </a>{' '}
              {t('settings.apps.telegram.linkAfter')}
            </p>
          )}
          {estado.chats.length > 0 && (
            <ul className="lista-apps">
              {estado.chats.map((c) => (
                <li key={c.id} className="linha-conta">
                  <span className="icone-app" style={{ width: 34, height: 34 }} aria-hidden="true">
                    <Icone nome="conversa" tamanho={17} />
                  </span>
                  <span className="item-textos">
                    <span className="item-nome">
                      {c.nomeChat || t('settings.apps.telegram.chatFallback')}
                    </span>
                    <span className="item-sub">
                      {t('settings.apps.telegram.chatInfo', {
                        agente: nomeDo(c.agenteId),
                        quando: quando(c.criadoEm),
                      })}
                    </span>
                  </span>
                  <Botao pequeno tipo="fantasma" onClick={() => faz(() => api.desligaTelegram(ws, c.id))}>
                    {t('settings.apps.telegram.disconnect')}
                  </Botao>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {erro && <p className="erro-texto pequeno">{erro}</p>}
    </section>
  )
}
