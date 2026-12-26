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
} from '@broto/types'
import { type FormEvent, useCallback, useState } from 'react'
import { api } from '../../../client/api'
import { useAppState } from '../../../client/store'
import { useT } from '../../../common/i18n'
import { useFetched } from '../../../hooks/fetched'
import { useLoad } from '../../../hooks/load'
import { useInterval } from '../../../hooks/teamPackage'
import { Button, Field, Label, Segmented } from '../../../primitives/base'
import { Choice } from '../../../primitives/Choice'
import { Icon } from '../../../primitives/Icon'
import { Loaded } from '../../../primitives/Loaded'
import { noticesNotify } from '../../../primitives/Notices'
import { Failure, Skeleton } from '../../../primitives/States'
import { accountDetail } from './accounts'

type Mode = 'auto' | VoiceEngine['tipo']

export function thatAccountsTranscribe(accounts: AiAccount[]): AiAccount[] {
  return accounts.filter(
    (c) =>
      c.provedor === 'openai' &&
      !c.removidaEm &&
      c.estado !== 'disabled' &&
      addressVoiceProvider(c.enderecoBase) !== null,
  )
}

export const voiceModelsOf = (p: VoiceProvider | null) =>
  VOICE_PROVIDERS.find((x) => x.id === p)?.modelos ?? []

export const percent = (s: Extract<VoiceModelState, { estado: 'baixando' }>) =>
  Math.floor((100 * s.feitos) / Math.max(1, s.total))

export function VoiceSection() {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const can = useAppState((e) => e.painel?.permissoes.includes('chaves.ia')) ?? false
  const [situation, setSituation] = useState<VoiceSituation | null>(null)
  const [failed, setFailed] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [mode, setMode] = useState<Mode>('auto')

  const load = useCallback(() => {
    setFailed(false)
    api
      .voz(ws)
      .then((s) => {
        setSituation(s)
        setMode(s.motor?.tipo ?? 'auto')
      })
      .catch(() => setFailed(true))
  }, [ws])
  useLoad(load, [load])
  const accounts = useFetched(() => (can ? api.contasIa(ws) : Promise.resolve([])), [ws, can ? 1 : 0])

  const downloading = situation?.locais.some((l) => l.situacao.estado === 'baixando')
  useInterval(
    () =>
      api
        .voz(ws)
        .then(setSituation)
        .catch(() => {}),
    downloading ? 1000 : null,
  )

  const save = async (engine: VoiceEngine | null, key?: string | null) => {
    setError('')
    setBusy(true)
    try {
      setSituation(await api.escolheVoz(ws, { motor: engine, ...(key === undefined ? {} : { chave: key }) }))
      return true
    } catch (e) {
      setError((e as Error).message)
      return false
    } finally {
      setBusy(false)
    }
  }
  const useLocal = async (id: LocalVoiceModel) => {
    if (!(await save({ tipo: 'local', modelo: id }))) return
    const s = situation?.locais.find((l) => l.id === id)?.situacao
    if (s?.estado !== 'pronto') await download(id)
  }
  const download = async (id: LocalVoiceModel) => {
    setError('')
    try {
      setSituation(await api.baixaVoz(ws, id))
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const remove = async (id: LocalVoiceModel) => {
    setError('')
    try {
      setSituation(await api.apagaVoz(ws, id))
    } catch (e) {
      setError((e as Error).message)
    }
  }

  if (failed) return <Failure nivel="h3" titulo={t('settings.voice.loadFailed')} aoTentar={load} />
  if (!situation) return <Skeleton rotulo={t('settings.voice.loading')} linhas={3} alturaMinima={160} />
  const engine = situation.motor

  return (
    <section className="grupo-apps">
      <h3>{t('settings.voice.title')}</h3>
      <p className="discreto pequeno">{t('settings.voice.intro')}</p>
      <div className="pilha">
        <p>
          {situation.transcreve ? (
            <Label papel="pronto" icone="ok">
              {t('settings.voice.transcribingWith', { usando: situation.usando ?? '' })}
            </Label>
          ) : (
            <Label papel="atencao" icone="aviso">
              {t('settings.voice.notTranscribing')}
            </Label>
          )}
        </p>
        {error && (
          <p className="erro-texto pequeno" role="alert">
            {error}
          </p>
        )}
        <Segmented
          rotulo={t('settings.voice.engine')}
          valor={mode}
          opcoes={[
            { valor: 'local', texto: t('settings.voice.mode.local') },
            { valor: 'conta', texto: t('settings.voice.mode.account') },
            { valor: 'chave', texto: t('settings.voice.mode.key') },
            { valor: 'auto', texto: t('settings.voice.mode.auto') },
          ]}
          desligado={!can}
          muda={(v) => setMode(v)}
        />

        {mode === 'local' &&
          (situation.localDisponivel ? (
            <>
              <p className="discreto pequeno">{t('settings.voice.localHint')}</p>
              <ul className="lista-apps">
                {LOCAL_VOICE_MODELS.map((m) => {
                  const s = situation.locais.find((l) => l.id === m.id)?.situacao ?? { estado: 'ausente' }
                  const inUsage = engine?.tipo === 'local' && engine.modelo === m.id
                  return (
                    <li key={m.id} className="linha-conta">
                      <span className="icone-app" aria-hidden="true">
                        <Icon nome="mic" tamanho={16} />
                      </span>
                      <span className="item-textos">
                        <span className="item-nome">
                          {m.nome}{' '}
                          {inUsage && (
                            <Label papel="pronto" icone="ok">
                              {t('settings.voice.inUse')}
                            </Label>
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
                          {t('settings.voice.downloading', { n: percent(s) })}
                        </span>
                      ) : (
                        can && (
                          <span className="linha">
                            {!inUsage && (
                              <Button pequeno tipo="principal" disabled={busy} onClick={() => useLocal(m.id)}>
                                {s.estado === 'pronto'
                                  ? t('settings.voice.useThis')
                                  : t('settings.voice.downloadAndUse')}
                              </Button>
                            )}
                            {inUsage && s.estado !== 'pronto' && (
                              <Button pequeno onClick={() => download(m.id)}>
                                {s.estado === 'erro'
                                  ? t('settings.voice.retry')
                                  : t('settings.voice.download')}
                              </Button>
                            )}
                            {s.estado === 'pronto' && !inUsage && (
                              <Button pequeno tipo="fantasma" onClick={() => remove(m.id)}>
                                {t('settings.voice.delete')}
                              </Button>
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

        {mode === 'conta' && (
          <Loaded work={accounts}>
            {(contas) => <ByAccount contas={contas} motor={engine} pode={can} ocupado={busy} salva={save} />}
          </Loaded>
        )}
        {mode === 'chave' && (
          <ByKey motor={engine} guardada={situation.chaveGuardada} pode={can} ocupado={busy} salva={save} />
        )}
        {mode === 'auto' && (
          <div className="pilha">
            <p className="discreto pequeno">{t('settings.voice.autoHint')}</p>
            {can && engine && (
              <Button pequeno disabled={busy} onClick={() => save(null)}>
                {t('settings.voice.backToAuto')}
              </Button>
            )}
          </div>
        )}
      </div>
    </section>
  )
}

type Save = (engine: VoiceEngine | null, key?: string | null) => Promise<boolean>

function ByAccount({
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
  salva: Save
}) {
  const { t } = useT()
  const good = thatAccountsTranscribe(contas)
  const current = motor?.tipo === 'conta' ? motor : null
  const [accountId, setAccountId] = useState(current?.contaId ?? good[0]?.id ?? '')
  const account = good.find((c) => c.id === accountId)
  const models = voiceModelsOf(addressVoiceProvider(account?.enderecoBase))
  const [model, setModel] = useState(current?.modelo ?? models[0] ?? '')
  if (!good.length) return <p className="discreto pequeno">{t('settings.voice.noAccounts')}</p>
  const send = (e: FormEvent) => {
    e.preventDefault()
    if (account && model.trim()) salva({ tipo: 'conta', contaId: account.id, modelo: model.trim() })
  }
  return (
    <form className="pilha" onSubmit={send}>
      <p className="discreto pequeno">{t('settings.voice.accountHint')}</p>
      <Choice
        rotulo={t('settings.voice.account')}
        cheia
        desativado={!pode}
        valor={accountId}
        opcoes={good.map((c) => ({ valor: c.id, rotulo: c.apelido, sub: accountDetail(c) }))}
        muda={(v) => {
          setAccountId(v)
          const c = good.find((x) => x.id === v)
          setModel(voiceModelsOf(addressVoiceProvider(c?.enderecoBase))[0] ?? '')
        }}
      />
      <ModelField modelos={models} valor={model} muda={setModel} desativado={!pode} />
      {pode && (
        <Button tipo="principal" type="submit" disabled={ocupado || !model.trim()}>
          {t('settings.voice.useAccount')}
        </Button>
      )}
    </form>
  )
}

function ByKey({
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
  salva: Save
}) {
  const { t } = useT()
  const current = motor?.tipo === 'chave' ? motor : null
  const [provider, setProvider] = useState<VoiceProvider>(current?.provedor ?? 'groq')
  const [url, setUrl] = useState(current?.url ?? '')
  const [model, setModel] = useState(current?.modelo ?? voiceModelsOf(current?.provedor ?? 'groq')[0] ?? '')
  const [key, setKey] = useState('')
  const other = provider === 'outro'
  const missKey = !other && !key.trim() && !guardada
  const send = async (e: FormEvent) => {
    e.preventDefault()
    const ok = await salva(
      {
        tipo: 'chave',
        provedor: provider,
        modelo: model.trim(),
        ...(other && url.trim() ? { url: url.trim() } : {}),
      },
      key.trim() || undefined,
    )
    if (ok) setKey('')
  }
  return (
    <form className="pilha" onSubmit={send}>
      <p className="discreto pequeno">{t('settings.voice.keyHint')}</p>
      <Choice
        rotulo={t('settings.voice.service')}
        cheia
        desativado={!pode}
        valor={provider}
        opcoes={VOICE_PROVIDERS.map((p) => ({ valor: p.id, rotulo: p.nome }))}
        muda={(v) => {
          setProvider(v)
          setModel(voiceModelsOf(v)[0] ?? '')
        }}
      />
      {other && (
        <Field rotulo={t('settings.voice.address')} dica={t('settings.voice.addressHint')}>
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={'http://voz.empresa.local:8000/v1'}
            className="mono"
            disabled={!pode}
          />
        </Field>
      )}
      <ModelField modelos={voiceModelsOf(provider)} valor={model} muda={setModel} desativado={!pode} />
      <Field
        rotulo={other ? t('settings.voice.keyOptional') : t('settings.voice.key')}
        dica={guardada ? t('settings.voice.keyStored') : t('settings.voice.keyEncrypted')}
      >
        <input
          value={key}
          onChange={(e) => setKey(e.target.value)}
          type="password"
          autoComplete="off"
          className="mono"
          disabled={!pode}
          placeholder={guardada ? '••••••••' : ''}
        />
      </Field>
      {pode && (
        <span className="linha">
          <Button
            tipo="principal"
            type="submit"
            disabled={ocupado || !model.trim() || missKey || (other && !url.trim())}
          >
            {t('settings.voice.useKey')}
          </Button>
          {guardada && (
            <Button
              tipo="fantasma"
              disabled={ocupado}
              onClick={() => salva(motor?.tipo === 'chave' ? null : motor, null)}
            >
              {t('settings.voice.deleteKey')}
            </Button>
          )}
        </span>
      )}
    </form>
  )
}

function ModelField({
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
      <Choice
        rotulo={t('settings.voice.model')}
        cheia
        desativado={desativado}
        valor={valor}
        opcoes={modelos.map((m) => ({ valor: m, rotulo: m }))}
        muda={muda}
      />
    )
  return (
    <Field rotulo={t('settings.voice.model')} dica={t('settings.voice.modelHint')}>
      <input value={valor} onChange={(e) => muda(e.target.value)} className="mono" disabled={desativado} />
    </Field>
  )
}

export function VoiceDictionary() {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const can = useAppState((e) => e.painel?.permissoes.includes('workspace.ajustes')) ?? false
  const [terms, setTerms] = useState<string[] | null>(null)
  const [fresh, setNew] = useState('')
  useLoad(() => api.dicionarioVoz(ws).then(setTerms, () => setTerms([])), [ws])
  const put = (e: FormEvent) => {
    e.preventDefault()
    const term = fresh.trim()
    if (!term) return
    api.poeNoDicionario(ws, term).then(
      (l) => {
        setTerms(l)
        setNew('')
      },
      (x) => noticesNotify((x as Error).message, { erro: true }),
    )
  }
  return (
    <section className="grupo-apps dicionario-voz">
      <h3>{t('settings.voice.dictionary.title')}</h3>
      <p className="discreto pequeno">{t('settings.voice.dictionary.hint')}</p>
      <form className="linha" onSubmit={put}>
        <input
          value={fresh}
          onChange={(e) => setNew(e.target.value)}
          placeholder={t('settings.voice.dictionary.placeholder')}
          aria-label={t('settings.voice.dictionary.label')}
          maxLength={80}
        />
        <Button pequeno type="submit" disabled={!fresh.trim()}>
          {t('settings.voice.dictionary.add')}
        </Button>
      </form>
      {terms && terms.length > 0 && (
        <ul className="termos">
          {terms.map((term) => (
            <li key={term}>
              {term}
              {can && (
                <button
                  type="button"
                  className="botao-icone"
                  aria-label={t('settings.voice.dictionary.remove', { termo: term })}
                  onClick={() => api.tiraDoDicionario(ws, term).then(setTerms, () => {})}
                >
                  <Icon nome="x" tamanho={12} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
