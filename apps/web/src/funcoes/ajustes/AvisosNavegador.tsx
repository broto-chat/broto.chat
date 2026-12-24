import { useRef, useState } from 'react'
import { api } from '../../cliente/api'
import { currentLanguage, type Key, useT } from '../../comum/i18n'
import { useFocus } from '../../ganchos/dom'
import { useLoad } from '../../ganchos/load'
import { useAfter } from '../../ganchos/time'
import { Button, Label, type Role } from '../../primitivas/base'
import { Skeleton } from '../../primitivas/States'
import {
  type Aparelho,
  chaveParaUint8,
  type EstadoDoCartao,
  estadoDoCartao,
  idDoAparelho,
  ligadoEm,
  nomeDoAparelho,
  ordenaAparelhos,
  temSuporte,
} from './regrasDosAvisos'

const SELO: Record<EstadoDoCartao, { papel: Role; texto: Key }> = {
  carregando: { papel: 'neutro', texto: 'settings.notifications.push.badge.loading' },
  'sem-suporte': { papel: 'neutro', texto: 'settings.notifications.push.badge.unsupported' },
  desligado: { papel: 'neutro', texto: 'settings.notifications.push.badge.off' },
  bloqueado: { papel: 'erro', texto: 'settings.notifications.push.badge.blocked' },
  ligado: { papel: 'pronto', texto: 'settings.notifications.push.badge.on' },
}

const DESCRICAO: Record<Exclude<EstadoDoCartao, 'carregando'>, Key> = {
  'sem-suporte': 'settings.notifications.push.desc.unsupported',
  desligado: 'settings.notifications.push.desc.off',
  bloqueado: 'settings.notifications.push.desc.blocked',
  ligado: 'settings.notifications.push.desc.on',
}

const ambiente = () => ({
  temNotification: typeof Notification !== 'undefined',
  temServiceWorker: typeof navigator !== 'undefined' && 'serviceWorker' in navigator,
  temPushManager: typeof window !== 'undefined' && 'PushManager' in window,
  seguro: typeof window !== 'undefined' && window.isSecureContext,
  host: typeof location !== 'undefined' ? location.hostname : '',
})

async function inscricaoAtual(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration()
  return (await reg?.pushManager.getSubscription()) ?? null
}

export function AvisosNavegador() {
  const { t } = useT()
  const suporte = temSuporte(ambiente())
  const [permissao, setPermissao] = useState<NotificationPermission | 'indisponivel'>(
    typeof Notification === 'undefined' ? 'indisponivel' : Notification.permission,
  )
  const [atual, setAtual] = useState<string | null>(null)
  const [lista, setLista] = useState<Aparelho[] | null>(null)
  const [falhouLista, setFalhouLista] = useState(false)
  const [versao, setVersao] = useState(0)
  const [aguardando, setAguardando] = useState(false)
  const [erroLigar, setErroLigar] = useState(false)
  const [teste, setTeste] = useState<Key | null>(null)
  const [confirma, setConfirma] = useState<string | null>(null)
  const lista$ = useRef<HTMLUListElement>(null)
  const voltaPara = useRef<string | null>(null)

  useLoad(
    async (vivo) => {
      setFalhouLista(false)
      try {
        const r = await api.aparelhosPush()
        const sub = suporte ? await inscricaoAtual().catch(() => null) : null
        const id = sub ? await idDoAparelho(sub.endpoint) : null
        if (!vivo()) return
        setLista(r.aparelhos)
        setAtual(id)
      } catch {
        if (vivo()) setFalhouLista(true)
      }
    },
    [suporte, versao],
  )

  useAfter(() => setTeste(null), teste ? 4000 : null, [teste])

  const aparelhos = lista ? ordenaAparelhos(lista, atual) : []
  const inscrito = atual !== null && aparelhos.some((a) => a.id === atual)
  const estado: EstadoDoCartao =
    lista === null && !falhouLista ? 'carregando' : estadoDoCartao({ suporte, permissao, inscrito })

  const liga = async () => {
    setErroLigar(false)
    setAguardando(true)
    try {
      const r = await Notification.requestPermission()
      setPermissao(r)
      if (r !== 'granted') return
      const reg = await navigator.serviceWorker.ready
      const { chave } = await api.chavePush()
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: chaveParaUint8(chave),
        }))
      const j = sub.toJSON()
      if (!j.keys?.p256dh || !j.keys.auth) throw new Error('sem chaves')
      await api.inscrevePush({
        endpoint: sub.endpoint,
        keys: { p256dh: j.keys.p256dh, auth: j.keys.auth },
        nome: nomeDoAparelho(navigator.userAgent),
      })
      setVersao((v) => v + 1)
    } catch {
      setErroLigar(true)
    } finally {
      setAguardando(false)
    }
  }

  const desliga = async () => {
    try {
      const sub = await inscricaoAtual()
      if (sub) {
        await api.desligaPush(sub.endpoint)
        await sub.unsubscribe()
      }
      setVersao((v) => v + 1)
    } catch {
      setErroLigar(true)
    }
  }

  const manda = async () => {
    try {
      const r = await api.testaPush()
      setTeste(
        r.enviados > 0 ? 'settings.notifications.push.testSent' : 'settings.notifications.push.testMissed',
      )
    } catch {
      setTeste('settings.notifications.push.testMissed')
    }
  }

  const tira = async (a: Aparelho) => {
    setConfirma(null)
    try {
      if (a.id === atual) await desliga()
      else {
        await api.tiraPush(a.id)
        setVersao((v) => v + 1)
      }
      lista$.current?.focus()
    } catch {
      setFalhouLista(true)
    }
  }

  const cancela = (id: string) => {
    setConfirma(null)
    voltaPara.current = id
  }
  useFocus(() => {
    if (confirma !== null) return document.getElementById(`cancelar-${confirma}`)
    if (!voltaPara.current) return null
    const alvo = document.getElementById(`tirar-${voltaPara.current}`)
    voltaPara.current = null
    return alvo
  }, [confirma])

  const selo = SELO[estado]
  return (
    <>
      <section className="grupo-ajustes" aria-busy={estado === 'carregando'}>
        <div className="lista-ajustes">
          <div className="cartao-avisos">
            <div className="cartao-avisos-topo">
              <h3>{t('settings.notifications.push.title')}</h3>
              <Label papel={selo.papel}>{t(selo.texto)}</Label>
            </div>
            {estado === 'carregando' ? (
              <Skeleton rotulo={t('settings.notifications.push.loading')} linhas={2} />
            ) : (
              <p className="discreto">{t(DESCRICAO[estado])}</p>
            )}
            {estado === 'desligado' && (
              <div className="cartao-avisos-acoes">
                <Button tipo="principal" disabled={aguardando} onClick={liga}>
                  {aguardando
                    ? t('settings.notifications.push.waiting')
                    : t('settings.notifications.push.allow')}
                </Button>
              </div>
            )}
            {estado === 'ligado' && (
              <div className="cartao-avisos-acoes">
                <Button onClick={manda}>{t('settings.notifications.push.test')}</Button>
                <Button onClick={desliga}>{t('settings.notifications.push.disable')}</Button>
              </div>
            )}
            {erroLigar && (
              <p className="erro-texto" role="alert">
                {t('settings.notifications.push.enableFailed')}
              </p>
            )}
            <p className="discreto" role="status" aria-live="polite">
              {teste ? t(teste) : null}
            </p>
          </div>
        </div>
      </section>
      <section className="grupo-ajustes">
        <h3>{t('settings.notifications.push.devices')}</h3>
        {estado === 'bloqueado' && aparelhos.length > 0 && (
          <p className="discreto">{t('settings.notifications.push.blockedOthers')}</p>
        )}
        {estado === 'carregando' ? (
          <Skeleton rotulo={t('settings.notifications.push.loadingDevices')} linhas={2} />
        ) : falhouLista ? (
          <div className="cartao-avisos" role="alert">
            <p className="discreto">{t('settings.notifications.push.devicesFailed')}</p>
            <div className="cartao-avisos-acoes">
              <Button onClick={() => setVersao((v) => v + 1)}>
                {t('settings.notifications.push.retry')}
              </Button>
            </div>
          </div>
        ) : aparelhos.length === 0 ? (
          <p className="discreto">{t('settings.notifications.push.none')}</p>
        ) : (
          <ul className="aparelhos-avisos" ref={lista$} tabIndex={-1}>
            {aparelhos.map((a) => {
              const nomeAcessivel = a.nome || t('settings.notifications.push.browser')
              return (
                <li key={a.id} className="cartao-avisos aparelho-aviso">
                  <div className="item-textos">
                    <span className="item-nome">
                      {a.nome || t('settings.notifications.push.browser')}
                      {a.id === atual && (
                        <Label papel="neutro">{t('settings.notifications.push.thisDevice')}</Label>
                      )}
                    </span>
                    <span className="item-sub">
                      {t('settings.notifications.push.since', {
                        data: ligadoEm(a.criadoEm, currentLanguage()),
                      })}
                    </span>
                  </div>
                  {confirma === a.id ? (
                    <span className="aparelho-aviso-confirma">
                      <span>{t('settings.notifications.push.removeAsk')}</span>
                      <Button
                        pequeno
                        tipo="perigo"
                        aria-label={t('settings.notifications.push.removeNamed', { nome: nomeAcessivel })}
                        onClick={() => tira(a)}
                      >
                        {t('settings.notifications.push.remove')}
                      </Button>
                      <Button pequeno id={`cancelar-${a.id}`} onClick={() => cancela(a.id)}>
                        {t('settings.notifications.push.cancel')}
                      </Button>
                    </span>
                  ) : (
                    <Button
                      pequeno
                      id={`tirar-${a.id}`}
                      aria-label={t('settings.notifications.push.removeNamed', { nome: nomeAcessivel })}
                      onClick={() => setConfirma(a.id)}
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
