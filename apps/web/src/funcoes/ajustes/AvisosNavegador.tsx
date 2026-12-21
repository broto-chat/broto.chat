import { useRef, useState } from 'react'
import { api } from '../../cliente/api'
import { useCarrega } from '../../ganchos/carga'
import { useFoco } from '../../ganchos/dom'
import { useDepois } from '../../ganchos/tempo'
import { Botao, Etiqueta, type Papel } from '../../primitivas/base'
import { Esqueleto } from '../../primitivas/Estados'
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

const SELO: Record<EstadoDoCartao, { papel: Papel; texto: string }> = {
  carregando: { papel: 'neutro', texto: 'Carregando' },
  'sem-suporte': { papel: 'neutro', texto: 'Sem suporte' },
  desligado: { papel: 'neutro', texto: 'Desligado' },
  bloqueado: { papel: 'erro', texto: 'Bloqueado' },
  ligado: { papel: 'pronto', texto: 'Ligado' },
}

const DESCRICAO: Record<Exclude<EstadoDoCartao, 'carregando'>, string> = {
  'sem-suporte': 'Este navegador não avisa daqui. Abra pelo app de computador ou por um endereço https.',
  desligado: 'Ligue para receber avisos aqui.',
  bloqueado: 'O navegador bloqueou os avisos. Libere nas configurações do site e volte aqui.',
  ligado: 'Você recebe avisos neste navegador.',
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
  const [teste, setTeste] = useState<string | null>(null)
  const [confirma, setConfirma] = useState<string | null>(null)
  const lista$ = useRef<HTMLUListElement>(null)
  const voltaPara = useRef<string | null>(null)

  useCarrega(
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

  useDepois(() => setTeste(null), teste ? 4000 : null, [teste])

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
      setTeste(r.enviados > 0 ? 'Enviado. Deve chegar em instantes.' : 'Não chegou. Tente de novo.')
    } catch {
      setTeste('Não chegou. Tente de novo.')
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
  useFoco(() => {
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
              <h3>Avisos neste navegador</h3>
              <Etiqueta papel={selo.papel}>{selo.texto}</Etiqueta>
            </div>
            {estado === 'carregando' ? (
              <Esqueleto rotulo="Carregando avisos" linhas={2} />
            ) : (
              <p className="discreto">{DESCRICAO[estado]}</p>
            )}
            {estado === 'desligado' && (
              <div className="cartao-avisos-acoes">
                <Botao tipo="principal" disabled={aguardando} onClick={liga}>
                  {aguardando ? 'Aguardando…' : 'Permitir avisos'}
                </Botao>
              </div>
            )}
            {estado === 'ligado' && (
              <div className="cartao-avisos-acoes">
                <Botao onClick={manda}>Enviar aviso de teste</Botao>
                <Botao onClick={desliga}>Desligar</Botao>
              </div>
            )}
            {erroLigar && (
              <p className="erro-texto" role="alert">
                Não deu para ligar os avisos. Tente de novo.
              </p>
            )}
            <p className="discreto" role="status" aria-live="polite">
              {teste}
            </p>
          </div>
        </div>
      </section>
      <section className="grupo-ajustes">
        <h3>Aparelhos com avisos</h3>
        {estado === 'bloqueado' && aparelhos.length > 0 && (
          <p className="discreto">Este navegador está bloqueado. Os aparelhos abaixo são outros.</p>
        )}
        {estado === 'carregando' ? (
          <Esqueleto rotulo="Carregando aparelhos" linhas={2} />
        ) : falhouLista ? (
          <div className="cartao-avisos" role="alert">
            <p className="discreto">Não deu para ver os aparelhos.</p>
            <div className="cartao-avisos-acoes">
              <Botao onClick={() => setVersao((v) => v + 1)}>Tentar de novo</Botao>
            </div>
          </div>
        ) : aparelhos.length === 0 ? (
          <p className="discreto">Nenhum aparelho com avisos ainda.</p>
        ) : (
          <ul className="aparelhos-avisos" ref={lista$} tabIndex={-1}>
            {aparelhos.map((a) => {
              const nomeAcessivel = a.nome || 'Navegador'
              return (
                <li key={a.id} className="cartao-avisos aparelho-aviso">
                  <div className="item-textos">
                    <span className="item-nome">
                      {a.nome || 'Navegador'}
                      {a.id === atual && <Etiqueta papel="neutro">Este aparelho</Etiqueta>}
                    </span>
                    <span className="item-sub">{ligadoEm(a.criadoEm)}</span>
                  </div>
                  {confirma === a.id ? (
                    <span className="aparelho-aviso-confirma">
                      <span>Tirar este aparelho?</span>
                      <Botao
                        pequeno
                        tipo="perigo"
                        aria-label={`Tirar ${nomeAcessivel}`}
                        onClick={() => tira(a)}
                      >
                        Tirar
                      </Botao>
                      <Botao pequeno id={`cancelar-${a.id}`} onClick={() => cancela(a.id)}>
                        Cancelar
                      </Botao>
                    </span>
                  ) : (
                    <Botao
                      pequeno
                      id={`tirar-${a.id}`}
                      aria-label={`Tirar ${nomeAcessivel}`}
                      onClick={() => setConfirma(a.id)}
                    >
                      Tirar
                    </Botao>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>
      <p className="discreto">
        Os avisos usam o serviço do seu navegador. O conteúdo da conversa não passa por ele.
      </p>
    </>
  )
}
