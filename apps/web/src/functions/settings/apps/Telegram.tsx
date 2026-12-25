import type { ChatTelegram } from '@broto/types'
import { useCallback, useState } from 'react'
import { api } from '../../../client/api'
import { useAppState } from '../../../client/store'
import { useT } from '../../../common/i18n'
import { useLoad } from '../../../hooks/load'
import { Button, Field, when } from '../../../primitives/base'
import { Choice } from '../../../primitives/Choice'
import { Icon } from '../../../primitives/Icon'
import { agentOption } from '../../../primitives/options'

export function TelegramSection() {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const agents = useAppState((e) => e.painel?.agentes) ?? []
  const main = useAppState((e) => e.painel?.workspace.ajustes.principalId)
  const [state, setState] = useState<{
    bot: { usuario: string } | null
    podeConfigurar: boolean
    chats: ChatTelegram[]
  } | null>(null)
  const [token, setToken] = useState('')
  const [agentId, setAgentId] = useState('')
  const [link, setLink] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const active = agents.filter((a) => !a.arquivado)
  const who = agentId || main || active[0]?.id || ''

  const load = useCallback(() => {
    api
      .telegram(ws)
      .then(setState)
      .catch(() => setState(null))
  }, [ws])
  useLoad(load, [load], { aCada: 5000 })

  const does = async (f: () => Promise<unknown>) => {
    setError('')
    setBusy(true)
    try {
      await f()
      load()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (!state) return null
  const nameOf = (id: string) =>
    agents.find((a) => a.id === id)?.nome ?? t('settings.apps.telegram.agentFallback')

  return (
    <section className="grupo-apps secao-telegram">
      <div className="linha">
        <h3>{'Telegram'}</h3>
        {state.bot && <span className="discreto pequeno">@{state.bot.usuario}</span>}
        <span className="espaco" />
        {state.bot && state.podeConfigurar && (
          <Button pequeno tipo="fantasma" onClick={() => does(() => api.tiraTelegram(ws))} disabled={busy}>
            {t('settings.apps.telegram.removeBot')}
          </Button>
        )}
      </div>
      {!state.bot ? (
        state.podeConfigurar ? (
          <form
            className="telegram-token"
            onSubmit={(e) => {
              e.preventDefault()
              does(async () => {
                await api.ligaTelegram(ws, token.trim())
                setToken('')
              })
            }}
          >
            <p className="discreto">{t('settings.apps.telegram.setup')}</p>
            <div className="linha">
              <Field rotulo={t('settings.apps.telegram.tokenLabel')}>
                <input
                  type="password"
                  autoComplete="off"
                  value={token}
                  onChange={(e) => setToken(e.currentTarget.value)}
                  placeholder={'123456789:AA…'}
                />
              </Field>
              <Button tipo="principal" type="submit" disabled={!token.trim() || busy}>
                {busy ? t('settings.apps.telegram.checking') : t('settings.apps.telegram.connectBot')}
              </Button>
            </div>
          </form>
        ) : (
          <p className="discreto">{t('settings.apps.telegram.askAdmin')}</p>
        )
      ) : (
        <>
          <div className="linha telegram-ligar">
            <span className="discreto">{t('settings.apps.telegram.talkTo')}</span>
            <Choice
              rotulo={t('settings.apps.telegram.agent')}
              valor={who}
              opcoes={active.map((a) => agentOption(a))}
              muda={setAgentId}
              tamanho="p"
            />
            <Button
              pequeno
              icone="link"
              disabled={!who || busy}
              onClick={() =>
                does(async () => {
                  const r = await api.linkTelegram(ws, who)
                  setLink(r.link)
                  try {
                    window.open(r.link, '_blank', 'noopener')
                  } catch {}
                })
              }
            >
              {t('settings.apps.telegram.connectMine')}
            </Button>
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
          {state.chats.length > 0 && (
            <ul className="lista-apps">
              {state.chats.map((c) => (
                <li key={c.id} className="linha-conta">
                  <span className="icone-app" style={{ width: 34, height: 34 }} aria-hidden="true">
                    <Icon nome="conversa" tamanho={17} />
                  </span>
                  <span className="item-textos">
                    <span className="item-nome">
                      {c.nomeChat || t('settings.apps.telegram.chatFallback')}
                    </span>
                    <span className="item-sub">
                      {t('settings.apps.telegram.chatInfo', {
                        agente: nameOf(c.agenteId),
                        quando: when(c.criadoEm),
                      })}
                    </span>
                  </span>
                  <Button pequeno tipo="fantasma" onClick={() => does(() => api.desligaTelegram(ws, c.id))}>
                    {t('settings.apps.telegram.disconnect')}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {error && <p className="erro-texto pequeno">{error}</p>}
    </section>
  )
}
