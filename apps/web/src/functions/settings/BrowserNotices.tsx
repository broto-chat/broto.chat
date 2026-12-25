import { useRef, useState } from 'react'
import { api } from '../../client/api'
import { currentLanguage, type Key, useT } from '../../common/i18n'
import { noticesRenewed } from '../../common/noticeSession'
import { useFocus } from '../../hooks/dom'
import { useLoad } from '../../hooks/load'
import { useAfter } from '../../hooks/teamPackage'
import { Button, Label, type Role } from '../../primitives/base'
import { Skeleton } from '../../primitives/States'
import {
  type CardState,
  cardState,
  type Device,
  deviceId,
  deviceName,
  enabledIn,
  hasSupport,
  keyForUint8,
  sortDevices,
} from './noticeRules'

const BADGE: Record<CardState, { papel: Role; texto: Key }> = {
  carregando: { papel: 'neutro', texto: 'settings.notifications.push.badge.loading' },
  'sem-suporte': { papel: 'neutro', texto: 'settings.notifications.push.badge.unsupported' },
  desligado: { papel: 'neutro', texto: 'settings.notifications.push.badge.off' },
  bloqueado: { papel: 'erro', texto: 'settings.notifications.push.badge.blocked' },
  ligado: { papel: 'pronto', texto: 'settings.notifications.push.badge.on' },
}

const DESCRIPTION: Record<Exclude<CardState, 'carregando'>, Key> = {
  'sem-suporte': 'settings.notifications.push.desc.unsupported',
  desligado: 'settings.notifications.push.desc.off',
  bloqueado: 'settings.notifications.push.desc.blocked',
  ligado: 'settings.notifications.push.desc.on',
}

const environment = () => ({
  temNotification: typeof Notification !== 'undefined',
  temServiceWorker: typeof navigator !== 'undefined' && 'serviceWorker' in navigator,
  temPushManager: typeof window !== 'undefined' && 'PushManager' in window,
  seguro: typeof window !== 'undefined' && window.isSecureContext,
  host: typeof location !== 'undefined' ? location.hostname : '',
})

async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration()
  return (await reg?.pushManager.getSubscription()) ?? null
}

export function BrowserNotices() {
  const { t } = useT()
  const support = hasSupport(environment())
  const [permission, setPermission] = useState<NotificationPermission | 'indisponivel'>(
    typeof Notification === 'undefined' ? 'indisponivel' : Notification.permission,
  )
  const [current, setCurrent] = useState<string | null>(null)
  const [lista, setList] = useState<Device[] | null>(null)
  const [failedList, setFailedList] = useState(false)
  const [version, setVersion] = useState(0)
  const [waiting, setWaiting] = useState(false)
  const [errorEnable, setErrorEnable] = useState(false)
  const [test, setTest] = useState<Key | null>(null)
  const [confirma, setConfirm] = useState<string | null>(null)
  const lista$ = useRef<HTMLUListElement>(null)
  const rollbackFor = useRef<string | null>(null)

  useLoad(
    async (alive) => {
      setFailedList(false)
      try {
        await noticesRenewed()
        const r = await api.aparelhosPush()
        const sub = support ? await currentSubscription().catch(() => null) : null
        const id = sub ? await deviceId(sub.endpoint) : null
        if (!alive()) return
        setList(r.aparelhos)
        setCurrent(id)
      } catch {
        if (alive()) setFailedList(true)
      }
    },
    [support, version],
  )

  useAfter(() => setTest(null), test ? 4000 : null, [test])

  const devices = lista ? sortDevices(lista, current) : []
  const subscribed = current !== null && devices.some((a) => a.id === current)
  const state: CardState =
    lista === null && !failedList
      ? 'carregando'
      : cardState({ suporte: support, permissao: permission, inscrito: subscribed })

  const enable = async () => {
    setErrorEnable(false)
    setWaiting(true)
    try {
      const r = await Notification.requestPermission()
      setPermission(r)
      if (r !== 'granted') return
      const reg = await navigator.serviceWorker.ready
      const { chave } = await api.chavePush()
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyForUint8(chave),
        }))
      const j = sub.toJSON()
      if (!j.keys?.p256dh || !j.keys.auth) throw new Error('sem chaves')
      await api.inscrevePush({
        endpoint: sub.endpoint,
        keys: { p256dh: j.keys.p256dh, auth: j.keys.auth },
        nome: deviceName(navigator.userAgent),
      })
      setVersion((v) => v + 1)
    } catch {
      setErrorEnable(true)
    } finally {
      setWaiting(false)
    }
  }

  const disable = async () => {
    try {
      const sub = await currentSubscription()
      if (sub) {
        await api.desligaPush(sub.endpoint)
        await sub.unsubscribe()
      }
      setVersion((v) => v + 1)
    } catch {
      setErrorEnable(true)
    }
  }

  const send = async () => {
    try {
      const r = await api.testaPush()
      setTest(
        r.enviados > 0 ? 'settings.notifications.push.testSent' : 'settings.notifications.push.testMissed',
      )
    } catch {
      setTest('settings.notifications.push.testMissed')
    }
  }

  const take = async (a: Device) => {
    setConfirm(null)
    try {
      if (a.id === current) await disable()
      else {
        await api.tiraPush(a.id)
        setVersion((v) => v + 1)
      }
      lista$.current?.focus()
    } catch {
      setFailedList(true)
    }
  }

  const cancel = (id: string) => {
    setConfirm(null)
    rollbackFor.current = id
  }
  useFocus(() => {
    if (confirma !== null) return document.getElementById(`cancelar-${confirma}`)
    if (!rollbackFor.current) return null
    const target = document.getElementById(`tirar-${rollbackFor.current}`)
    rollbackFor.current = null
    return target
  }, [confirma])

  const badge = BADGE[state]
  return (
    <>
      <section className="grupo-ajustes" aria-busy={state === 'carregando'}>
        <div className="lista-ajustes">
          <div className="cartao-avisos">
            <div className="cartao-avisos-topo">
              <h3>{t('settings.notifications.push.title')}</h3>
              <Label papel={badge.papel}>{t(badge.texto)}</Label>
            </div>
            {state === 'carregando' ? (
              <Skeleton rotulo={t('settings.notifications.push.loading')} linhas={2} />
            ) : (
              <p className="discreto">{t(DESCRIPTION[state])}</p>
            )}
            {state === 'desligado' && (
              <div className="cartao-avisos-acoes">
                <Button tipo="principal" disabled={waiting} onClick={enable}>
                  {waiting
                    ? t('settings.notifications.push.waiting')
                    : t('settings.notifications.push.allow')}
                </Button>
              </div>
            )}
            {state === 'ligado' && (
              <div className="cartao-avisos-acoes">
                <Button onClick={send}>{t('settings.notifications.push.test')}</Button>
                <Button onClick={disable}>{t('settings.notifications.push.disable')}</Button>
              </div>
            )}
            {errorEnable && (
              <p className="erro-texto" role="alert">
                {t('settings.notifications.push.enableFailed')}
              </p>
            )}
            <p className="discreto" role="status" aria-live="polite">
              {test ? t(test) : null}
            </p>
          </div>
        </div>
      </section>
      <section className="grupo-ajustes">
        <h3>{t('settings.notifications.push.devices')}</h3>
        {state === 'bloqueado' && devices.length > 0 && (
          <p className="discreto">{t('settings.notifications.push.blockedOthers')}</p>
        )}
        {state === 'carregando' ? (
          <Skeleton rotulo={t('settings.notifications.push.loadingDevices')} linhas={2} />
        ) : failedList ? (
          <div className="cartao-avisos" role="alert">
            <p className="discreto">{t('settings.notifications.push.devicesFailed')}</p>
            <div className="cartao-avisos-acoes">
              <Button onClick={() => setVersion((v) => v + 1)}>
                {t('settings.notifications.push.retry')}
              </Button>
            </div>
          </div>
        ) : devices.length === 0 ? (
          <p className="discreto">{t('settings.notifications.push.none')}</p>
        ) : (
          <ul className="aparelhos-avisos" ref={lista$} tabIndex={-1}>
            {devices.map((a) => {
              const accessibleName = a.nome || t('settings.notifications.push.browser')
              return (
                <li key={a.id} className="cartao-avisos aparelho-aviso">
                  <div className="item-textos">
                    <span className="item-nome">
                      {a.nome || t('settings.notifications.push.browser')}
                      {a.id === current && (
                        <Label papel="neutro">{t('settings.notifications.push.thisDevice')}</Label>
                      )}
                    </span>
                    <span className="item-sub">
                      {t('settings.notifications.push.since', {
                        data: enabledIn(a.criadoEm, currentLanguage()),
                      })}
                    </span>
                  </div>
                  {confirma === a.id ? (
                    <span className="aparelho-aviso-confirma">
                      <span>{t('settings.notifications.push.removeAsk')}</span>
                      <Button
                        pequeno
                        tipo="perigo"
                        aria-label={t('settings.notifications.push.removeNamed', { nome: accessibleName })}
                        onClick={() => take(a)}
                      >
                        {t('settings.notifications.push.remove')}
                      </Button>
                      <Button pequeno id={`cancelar-${a.id}`} onClick={() => cancel(a.id)}>
                        {t('settings.notifications.push.cancel')}
                      </Button>
                    </span>
                  ) : (
                    <Button
                      pequeno
                      id={`tirar-${a.id}`}
                      aria-label={t('settings.notifications.push.removeNamed', { nome: accessibleName })}
                      onClick={() => setConfirm(a.id)}
                    >
                      {t('settings.notifications.push.remove')}
                    </Button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>
      <p className="discreto">{t('settings.notifications.push.privacy')}</p>
    </>
  )
}
