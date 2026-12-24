import {
  type AiAccount,
  addressVoiceProvider,
  LOCAL_VOICE_MODELS,
  type LocalVoiceModel,
  readableSize,
  VOICE_PROVIDERS,
  type VoiceEngine,
  type VoiceModelState,
  type VoiceProvider,
  type VoiceSituation,
  voiceModelSize,
} from '@broto/tipos'
import { type FormEvent, useCallback, useState } from 'react'
import { api } from '../../../cliente/api'
import { useEstado } from '../../../cliente/store'
import { useT } from '../../../comum/i18n'
import { useCarrega } from '../../../ganchos/carga'
import { useIntervalo } from '../../../ganchos/tempo'
import { avisa } from '../../../primitivas/Avisos'
import { Botao, Campo, Etiqueta, Segmentado } from '../../../primitivas/base'
import { Escolha } from '../../../primitivas/Escolha'
import { Esqueleto, Falha } from '../../../primitivas/Estados'
import { Icone } from '../../../primitivas/Icone'
import { detalheDaConta } from './contas'

type Modo = 'auto' | VoiceEngine['tipo']

export function contasQueTranscrevem(contas: AiAccount[]): AiAccount[] {
  return contas.filter(
    (c) =>
      c.provedor === 'openai' &&
      !c.removidaEm &&
      c.estado !== 'disabled' &&
      addressVoiceProvider(c.enderecoBase) !== null,
  )
}

export const modelosVozDe = (p: VoiceProvider | null) =>
  VOICE_PROVIDERS.find((x) => x.id === p)?.modelos ?? []

export const porcento = (s: Extract<VoiceModelState, { estado: 'baixando' }>) =>
  Math.floor((100 * s.feitos) / Math.max(1, s.total))

export function VozSecao() {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const pode = useEstado((e) => e.painel?.permissoes.includes('chaves.ia')) ?? false
  const [situacao, setSituacao] = useState<VoiceSituation | null>(null)
  const [contas, setContas] = useState<AiAccount[]>([])
  const [falhou, setFalhou] = useState(false)
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [modo, setModo] = useState<Modo>('auto')

  const carrega = useCallback(() => {
    setFalhou(false)
    api
      .voz(ws)
      .then((s) => {
        setSituacao(s)
        setModo(s.motor?.tipo ?? 'auto')
      })
      .catch(() => setFalhou(true))
    if (pode)
      api
        .contasIa(ws)
        .then(setContas)
        .catch(() => setContas([]))
  }, [ws, pode])
  useCarrega(carrega, [carrega])

  const baixando = situacao?.locais.some((l) => l.situacao.estado === 'baixando')
  useIntervalo(
    () =>
      api
        .voz(ws)
        .then(setSituacao)
        .catch(() => {}),
    baixando ? 1000 : null,
  )

  const salva = async (motor: VoiceEngine | null, chave?: string | null) => {
    setErro('')
    setOcupado(true)
    try {
      setSituacao(await api.escolheVoz(ws, { motor, ...(chave === undefined ? {} : { chave }) }))
      return true
    } catch (e) {
      setErro((e as Error).message)
      return false
    } finally {
      setOcupado(false)
    }
  }
  const usaLocal = async (id: LocalVoiceModel) => {
    if (!(await salva({ tipo: 'local', modelo: id }))) return
    const s = situacao?.locais.find((l) => l.id === id)?.situacao
    if (s?.estado !== 'pronto') await baixa(id)
  }
  const baixa = async (id: LocalVoiceModel) => {
    setErro('')
    try {
      setSituacao(await api.baixaVoz(ws, id))
    } catch (e) {
      setErro((e as Error).message)
    }
  }
  const apaga = async (id: LocalVoiceModel) => {
    setErro('')
    try {
      setSituacao(await api.apagaVoz(ws, id))
    } catch (e) {
      setErro((e as Error).message)
    }
  }

  if (falhou) return <Falha nivel="h3" titulo={t('settings.voice.loadFailed')} aoTentar={carrega} />
  if (!situacao) return <Esqueleto rotulo={t('settings.voice.loading')} linhas={3} alturaMinima={160} />
  const motor = situacao.motor

  return (
    <section className="grupo-apps">
      <h3>{t('settings.voice.title')}</h3>
      <p className="discreto pequeno">{t('settings.voice.intro')}</p>
      <div className="pilha">
        <p>
          {situacao.transcreve ? (
            <Etiqueta papel="pronto" icone="ok">
              {t('settings.voice.transcribingWith', { usando: situacao.usando ?? '' })}
            </Etiqueta>
          ) : (
            <Etiqueta papel="atencao" icone="aviso">
              {t('settings.voice.notTranscribing')}
            </Etiqueta>
          )}
        </p>
        {erro && (
          <p className="erro-texto pequeno" role="alert">
            {erro}
          </p>
        )}
        <Segmentado
          rotulo={t('settings.voice.engine')}
          valor={modo}
          opcoes={[
            { valor: 'local', texto: t('settings.voice.mode.local') },
            { valor: 'conta', texto: t('settings.voice.mode.account') },
            { valor: 'chave', texto: t('settings.voice.mode.key') },
            { valor: 'auto', texto: t('settings.voice.mode.auto') },
          ]}
          desligado={!pode}
          muda={(v) => setModo(v)}
        />

        {modo === 'local' &&
          (situacao.localDisponivel ? (
            <>
              <p className="discreto pequeno">{t('settings.voice.localHint')}</p>
              <ul className="lista-apps">
                {LOCAL_VOICE_MODELS.map((m) => {
                  const s = situacao.locais.find((l) => l.id === m.id)?.situacao ?? { estado: 'ausente' }
                  const emUso = motor?.tipo === 'local' && motor.modelo === m.id
                  return (
                    <li key={m.id} className="linha-conta">
                      <span className="icone-app" aria-hidden="true">
                        <Icone nome="mic" tamanho={16} />
                      </span>
                      <span className="item-textos">
                        <span className="item-nome">
                          {m.nome}{' '}
                          {emUso && (
                            <Etiqueta papel="pronto" icone="ok">
                              {t('settings.voice.inUse')}
                            </Etiqueta>
                          )}
                        </span>
                        <span className="item-sub">
                          {m.descricao} {readableSize(voiceModelSize(m))}.
                        </span>
                        {s.estado === 'erro' && <span className="item-sub erro-texto">{s.motivo}</span>}
                      </span>
                      {s.estado === 'baixando' ? (
                        <span className="discreto pequeno" role="status">
                          <span className="girando pequeno" aria-hidden="true" />{' '}
                          {t('settings.voice.downloading', { n: porcento(s) })}
                        </span>
                      ) : (
                        pode && (
                          <span className="linha">
                            {!emUso && (
                              <Botao
                                pequeno
                                tipo="principal"
                                disabled={ocupado}
                                onClick={() => usaLocal(m.id)}
                              >
                                {s.estado === 'pronto'
                                  ? t('settings.voice.useThis')
                                  : t('settings.voice.downloadAndUse')}
                              </Botao>
                            )}
                            {emUso && s.estado !== 'pronto' && (
                              <Botao pequeno onClick={() => baixa(m.id)}>
                                {s.estado === 'erro'
                                  ? t('settings.voice.retry')
                                  : t('settings.voice.download')}
                              </Botao>
                            )}
                            {s.estado === 'pronto' && !emUso && (
                              <Botao pequeno tipo="fantasma" onClick={() => apaga(m.id)}>
                                {t('settings.voice.delete')}
                              </Botao>
                            )}
                          </span>
                        )
                      )}
                    </li>
                  )
                })}
              </ul>
            </>
          ) : (
            <p className="discreto pequeno">{t('settings.voice.noLocal')}</p>
          ))}

        {modo === 'conta' && (
          <PorConta contas={contas} motor={motor} pode={pode} ocupado={ocupado} salva={salva} />
        )}
        {modo === 'chave' && (
          <PorChave
            motor={motor}
            guardada={situacao.chaveGuardada}
            pode={pode}
            ocupado={ocupado}
            salva={salva}
          />
        )}
        {modo === 'auto' && (
          <div className="pilha">
            <p className="discreto pequeno">{t('settings.voice.autoHint')}</p>
            {pode && motor && (
              <Botao pequeno disabled={ocupado} onClick={() => salva(null)}>
                {t('settings.voice.backToAuto')}
              </Botao>
            )}
          </div>
        )}
      </div>
    </section>
  )
}

type Salva = (motor: VoiceEngine | null, chave?: string | null) => Promise<boolean>

function PorConta({
  contas,
  motor,
  pode,
  ocupado,
  salva,
}: {
  contas: AiAccount[]
  motor: VoiceEngine | null
  pode: boolean
  ocupado: boolean
  salva: Salva
}) {
  const { t } = useT()
  const boas = contasQueTranscrevem(contas)
  const atual = motor?.tipo === 'conta' ? motor : null
  const [contaId, setContaId] = useState(atual?.contaId ?? boas[0]?.id ?? '')
  const conta = boas.find((c) => c.id === contaId)
  const modelos = modelosVozDe(addressVoiceProvider(conta?.enderecoBase))
  const [modelo, setModelo] = useState(atual?.modelo ?? modelos[0] ?? '')
  if (!boas.length) return <p className="discreto pequeno">{t('settings.voice.noAccounts')}</p>
  const envia = (e: FormEvent) => {
    e.preventDefault()
    if (conta && modelo.trim()) salva({ tipo: 'conta', contaId: conta.id, modelo: modelo.trim() })
  }
  return (
    <form className="pilha" onSubmit={envia}>
      <p className="discreto pequeno">{t('settings.voice.accountHint')}</p>
      <Escolha
        rotulo={t('settings.voice.account')}
        cheia
        desativado={!pode}
        valor={contaId}
        opcoes={boas.map((c) => ({ valor: c.id, rotulo: c.apelido, sub: detalheDaConta(c) }))}
        muda={(v) => {
          setContaId(v)
          const c = boas.find((x) => x.id === v)
          setModelo(modelosVozDe(addressVoiceProvider(c?.enderecoBase))[0] ?? '')
        }}
      />
      <CampoModelo modelos={modelos} valor={modelo} muda={setModelo} desativado={!pode} />
      {pode && (
        <Botao tipo="principal" type="submit" disabled={ocupado || !modelo.trim()}>
          {t('settings.voice.useAccount')}
        </Botao>
      )}
    </form>
  )
}

function PorChave({
  motor,
  guardada,
  pode,
  ocupado,
  salva,
}: {
  motor: VoiceEngine | null
  guardada: boolean
  pode: boolean
  ocupado: boolean
  salva: Salva
}) {
  const { t } = useT()
  const atual = motor?.tipo === 'chave' ? motor : null
  const [provedor, setProvedor] = useState<VoiceProvider>(atual?.provedor ?? 'groq')
  const [url, setUrl] = useState(atual?.url ?? '')
  const [modelo, setModelo] = useState(atual?.modelo ?? modelosVozDe(atual?.provedor ?? 'groq')[0] ?? '')
  const [chave, setChave] = useState('')
  const outro = provedor === 'outro'
  const faltaChave = !outro && !chave.trim() && !guardada
  const envia = async (e: FormEvent) => {
    e.preventDefault()
    const ok = await salva(
      { tipo: 'chave', provedor, modelo: modelo.trim(), ...(outro && url.trim() ? { url: url.trim() } : {}) },
      chave.trim() || undefined,
    )
    if (ok) setChave('')
  }
  return (
    <form className="pilha" onSubmit={envia}>
      <p className="discreto pequeno">{t('settings.voice.keyHint')}</p>
      <Escolha
        rotulo={t('settings.voice.service')}
        cheia
        desativado={!pode}
        valor={provedor}
        opcoes={VOICE_PROVIDERS.map((p) => ({ valor: p.id, rotulo: p.nome }))}
        muda={(v) => {
          setProvedor(v)
          setModelo(modelosVozDe(v)[0] ?? '')
        }}
      />
      {outro && (
        <Campo rotulo={t('settings.voice.address')} dica={t('settings.voice.addressHint')}>
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={'http://voz.empresa.local:8000/v1'}
            className="mono"
            disabled={!pode}
          />
        </Campo>
      )}
      <CampoModelo modelos={modelosVozDe(provedor)} valor={modelo} muda={setModelo} desativado={!pode} />
      <Campo
        rotulo={outro ? t('settings.voice.keyOptional') : t('settings.voice.key')}
        dica={guardada ? t('settings.voice.keyStored') : t('settings.voice.keyEncrypted')}
      >
        <input
          value={chave}
          onChange={(e) => setChave(e.target.value)}
          type="password"
          autoComplete="off"
          className="mono"
          disabled={!pode}
          placeholder={guardada ? '••••••••' : ''}
        />
      </Campo>
      {pode && (
        <span className="linha">
          <Botao
            tipo="principal"
            type="submit"
            disabled={ocupado || !modelo.trim() || faltaChave || (outro && !url.trim())}
          >
            {t('settings.voice.useKey')}
          </Botao>
          {guardada && (
            <Botao
              tipo="fantasma"
              disabled={ocupado}
              onClick={() => salva(motor?.tipo === 'chave' ? null : motor, null)}
            >
              {t('settings.voice.deleteKey')}
            </Botao>
          )}
        </span>
      )}
    </form>
  )
}

function CampoModelo({
  modelos,
  valor,
  muda,
  desativado,
}: {
  modelos: string[]
  valor: string
  muda: (v: string) => void
  desativado: boolean
}) {
  const { t } = useT()
  if (modelos.length)
    return (
      <Escolha
        rotulo={t('settings.voice.model')}
        cheia
        desativado={desativado}
        valor={valor}
        opcoes={modelos.map((m) => ({ valor: m, rotulo: m }))}
        muda={muda}
      />
    )
  return (
    <Campo rotulo={t('settings.voice.model')} dica={t('settings.voice.modelHint')}>
      <input value={valor} onChange={(e) => muda(e.target.value)} className="mono" disabled={desativado} />
    </Campo>
  )
}

export function DicionarioDaVoz() {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const pode = useEstado((e) => e.painel?.permissoes.includes('workspace.ajustes')) ?? false
  const [termos, setTermos] = useState<string[] | null>(null)
  const [novo, setNovo] = useState('')
  useCarrega(() => api.dicionarioVoz(ws).then(setTermos, () => setTermos([])), [ws])
  const poe = (e: FormEvent) => {
    e.preventDefault()
    const termo = novo.trim()
    if (!termo) return
    api.poeNoDicionario(ws, termo).then(
      (l) => {
        setTermos(l)
        setNovo('')
      },
      (x) => avisa((x as Error).message, { erro: true }),
    )
  }
  return (
    <section className="grupo-apps dicionario-voz">
      <h3>{t('settings.voice.dictionary.title')}</h3>
      <p className="discreto pequeno">{t('settings.voice.dictionary.hint')}</p>
      <form className="linha" onSubmit={poe}>
        <input
          value={novo}
          onChange={(e) => setNovo(e.target.value)}
          placeholder={t('settings.voice.dictionary.placeholder')}
          aria-label={t('settings.voice.dictionary.label')}
          maxLength={80}
        />
        <Botao pequeno type="submit" disabled={!novo.trim()}>
          {t('settings.voice.dictionary.add')}
        </Botao>
      </form>
      {termos && termos.length > 0 && (
        <ul className="termos">
          {termos.map((termo) => (
            <li key={termo}>
              {termo}
              {pode && (
                <button
                  type="button"
                  className="botao-icone"
                  aria-label={t('settings.voice.dictionary.remove', { termo })}
                  onClick={() => api.tiraDoDicionario(ws, termo).then(setTermos, () => {})}
                >
                  <Icone nome="x" tamanho={12} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
