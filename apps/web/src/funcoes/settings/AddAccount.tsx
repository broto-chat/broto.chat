import type { AiAccount } from '@broto/types'
import { type FormEvent, useRef, useState } from 'react'
import { api } from '../../cliente/api'
import { type Key, useT } from '../../comum/i18n'
import { useCancelInputOnExit } from '../../ganchos/accounts'
import { Button, Field, Segmented } from '../../primitivas/base'
import { Icon } from '../../primitivas/Icon'
import { Logo } from '../../primitivas/Logo'
import { Modal } from '../../primitivas/Modal'
import { AddCodexAccount } from './AddCodexAccount'

type Type = 'claude' | 'codex' | 'anthropic' | 'openai' | 'compativel' | 'local'

const OPENAI_GREEN = '#10a37f'

const TYPES: { id: Type; nome: Key; texto: Key; logo: string; letra: string; cor: string }[] = [
  {
    id: 'claude',
    nome: 'settings.addAccount.claude.name',
    texto: 'settings.addAccount.claude.hint',
    logo: 'claude',
    letra: 'C',
    cor: '#d97757',
  },
  {
    id: 'codex',
    nome: 'settings.addAccount.codex.name',
    texto: 'settings.addAccount.codex.hint',
    logo: 'openai',
    letra: 'X',
    cor: OPENAI_GREEN,
  },
  {
    id: 'anthropic',
    nome: 'settings.addAccount.anthropic.name',
    texto: 'settings.addAccount.anthropic.hint',
    logo: 'anthropic',
    letra: 'A',
    cor: '#d97757',
  },
  {
    id: 'openai',
    nome: 'settings.addAccount.openai.name',
    texto: 'settings.addAccount.openai.hint',
    logo: 'openai',
    letra: 'O',
    cor: OPENAI_GREEN,
  },
  {
    id: 'compativel',
    nome: 'settings.addAccount.compatible.name',
    texto: 'settings.addAccount.compatible.hint',
    logo: 'openrouter',
    letra: 'R',
    cor: '#6467f2',
  },
  {
    id: 'local',
    nome: 'settings.addAccount.local.name',
    texto: 'settings.addAccount.local.hint',
    logo: 'ollama',
    letra: 'L',
    cor: '#a3a3a3',
  },
]

const shortAddress = (u: string, defaultValue: string) =>
  u.replace(/^https?:\/\//, '').replace(/\/.*$/, '') || defaultValue

export function AddAccount({
  ws,
  fecha,
  pronta,
  reentra,
}: {
  ws: string
  fecha: () => void
  pronta: (c: AiAccount) => void
  reentra?: AiAccount
}) {
  const { t } = useT()
  const [type, setType] = useState<Type | null>(
    reentra ? (reentra.provedor === 'codex' ? 'codex' : 'claude') : null,
  )
  const [address, setAddress] = useState('')
  const [runtime, setRuntime] = useState<'ollama' | 'lmstudio'>('ollama')
  const [model, setModel] = useState('')
  const [nickname, setNickname] = useState('')
  const [key, setKey] = useState('')
  const [code, setCode] = useState('')
  const [input, setInput] = useState<{ id: string; url: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const openItem = useRef<string | null>(null)
  useCancelInputOnExit(ws, (w) => {
    if (openItem.current) void api.cancelaEntradaClaude(w, openItem.current).catch(() => {})
  })

  const doOpen = async () => {
    setError('')
    setBusy(true)
    try {
      const e = await api.entraClaude(ws, reentra?.id)
      openItem.current = e.id
      setInput(e)
      window.open(e.url, '_blank', 'noopener,noreferrer')
    } catch (x) {
      setError((x as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const send = async (ev: FormEvent) => {
    ev.preventDefault()
    setError('')
    setBusy(true)
    try {
      let account: AiAccount
      if (type === 'claude') {
        if (!input) return
        account = await api.codigoClaude(ws, input.id, code.trim(), nickname.trim() || undefined)
        openItem.current = null
      } else if (type === 'local') {
        account = await api.criaContaIa(ws, {
          provedor: 'ollama',
          apelido: nickname.trim() || (runtime === 'lmstudio' ? 'LM Studio' : 'Ollama'),
          runtime,
          enderecoBase:
            address.trim() ||
            (runtime === 'lmstudio' ? 'http://localhost:1234/v1' : 'http://localhost:11434/v1'),
          ...(model.trim() ? { modelo: model.trim() } : {}),
          ...(key.trim() ? { credencial: key.trim() } : {}),
        })
      } else if (type) {
        account = await api.criaContaIa(ws, {
          provedor: type === 'anthropic' ? 'anthropic' : 'openai',
          apelido:
            nickname.trim() ||
            (type === 'anthropic'
              ? 'Anthropic'
              : type === 'openai'
                ? 'OpenAI'
                : shortAddress(address, t('settings.addAccount.compatible.name'))),
          credencial: key.trim(),
          ...(type === 'compativel' ? { enderecoBase: address.trim() } : {}),
        })
      } else return
      pronta(account)
      fecha()
    } catch (x) {
      setError((x as Error).message)
      if (type === 'claude') {
        openItem.current = null
        setInput(null)
        setCode('')
      }
    } finally {
      setBusy(false)
    }
  }

  if (type === 'codex')
    return (
      <AddCodexAccount
        ws={ws}
        fecha={fecha}
        pronta={pronta}
        reentra={reentra}
        volta={reentra ? undefined : () => setType(null)}
      />
    )
  const claude = type === 'claude'
  const canSend = claude
    ? Boolean(input && code.trim())
    : type === 'local'
      ? true
      : type === 'compativel'
        ? Boolean(key.trim() && address.trim())
        : Boolean(key.trim())
  const chosen = TYPES.find((x) => x.id === type)
  return (
    <Modal
      titulo={
        reentra
          ? t('settings.addAccount.signInAgain', { apelido: reentra.apelido })
          : t('settings.addAccount.title')
      }
      texto={reentra ? undefined : t('settings.addAccount.hint')}
      fecha={fecha}
      largura="medio"
      rodape={
        <>
          {type && !reentra ? (
            <Button
              tipo="fantasma"
              onClick={() => {
                setType(null)
                setError('')
              }}
            >
              {t('settings.addAccount.back')}
            </Button>
          ) : (
            <Button tipo="fantasma" onClick={fecha}>
              {t('settings.addAccount.cancel')}
            </Button>
          )}
          {type && (
            <Button tipo="principal" type="submit" form="adiciona-conta" disabled={!canSend || busy}>
              {busy ? t('settings.addAccount.checking') : t('settings.addAccount.connect')}
            </Button>
          )}
        </>
      }
    >
      {!type ? (
        <ul className="tipos-conta">
          {TYPES.map((tp) => (
            <li key={tp.id}>
              <button type="button" className="linha-app" onClick={() => setType(tp.id)}>
                <span
                  className="icone-app"
                  style={{ width: 38, height: 38, '--cor-app': tp.cor } as never}
                  aria-hidden="true"
                >
                  {Logo({ id: tp.logo, tamanho: 20 }) ?? tp.letra}
                </span>
                <span className="item-textos">
                  <span className="item-nome">{t(tp.nome)}</span>
                  <span className="item-sub">{t(tp.texto)}</span>
                </span>
                <Icon nome="direita" tamanho={16} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <form id="adiciona-conta" className="pilha" onSubmit={send}>
          {chosen && !reentra && (
            <p className="tipo-escolhido">
              <span
                className="icone-app"
                style={{ width: 28, height: 28, '--cor-app': chosen.cor } as never}
                aria-hidden="true"
              >
                {Logo({ id: chosen.logo, tamanho: 15 }) ?? chosen.letra}
              </span>
              <strong>{t(chosen.nome)}</strong>
            </p>
          )}
          {!reentra && (
            <Field rotulo={t('settings.addAccount.name')} dica={t('settings.addAccount.name.hint')}>
              <input
                value={nickname}
                maxLength={80}
                onChange={(e) => setNickname(e.target.value)}
                placeholder={
                  claude
                    ? t('settings.addAccount.name.placeholderClaude')
                    : t('settings.addAccount.name.placeholderKey')
                }
              />
            </Field>
          )}
          {claude ? (
            <>
              <ol className="passos-entrada">
                <li>
                  <span>{t('settings.addAccount.claude.step1')}</span>
                  <Button pequeno icone="externo" onClick={doOpen} disabled={busy}>
                    {input ? t('settings.addAccount.openAgain') : t('settings.addAccount.openPage')}
                  </Button>
                  {input && (
                    <a className="pequeno discreto quebra" href={input.url} target="_blank" rel="noreferrer">
                      {t('settings.addAccount.noOpen')}
                    </a>
                  )}
                </li>
                <li>
                  <span>{t('settings.addAccount.claude.step2')}</span>
                  <input
                    aria-label={t('settings.addAccount.codeLabel')}
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    disabled={!input}
                    autoComplete="off"
                    spellCheck={false}
                    className="mono"
                    maxLength={2000}
                  />
                </li>
              </ol>
              <p className="discreto pequeno">
                <Icon nome="cadeado" tamanho={12} className="inline" /> {t('settings.addAccount.privacy')}
              </p>
            </>
          ) : (
            <>
              {type === 'local' && (
                <div>
                  <p className="campo-rotulo">{t('settings.addAccount.runsOn')}</p>
                  <Segmented
                    rotulo={t('settings.addAccount.runsOn')}
                    valor={runtime}
                    opcoes={[
                      { valor: 'ollama', texto: 'Ollama' },
                      { valor: 'lmstudio', texto: 'LM Studio' },
                    ]}
                    muda={setRuntime}
                  />
                </div>
              )}
              {(type === 'compativel' || type === 'local') && (
                <Field
                  rotulo={t('settings.addAccount.address')}
                  dica={
                    type === 'local'
                      ? t('settings.addAccount.address.local')
                      : t('settings.addAccount.address.remote')
                  }
                >
                  <input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="mono"
                    placeholder={
                      type === 'local'
                        ? runtime === 'lmstudio'
                          ? 'http://localhost:1234/v1'
                          : 'http://localhost:11434/v1'
                        : 'https://'
                    }
                    required={type === 'compativel'}
                  />
                </Field>
              )}
              {type === 'local' && (
                <Field rotulo={t('settings.addAccount.model')} dica={t('settings.addAccount.model.hint')}>
                  <input
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    className="mono"
                    placeholder={t('settings.example.localModel')}
                  />
                </Field>
              )}
              <Field
                rotulo={
                  type === 'local' ? t('settings.addAccount.keyOptional') : t('settings.addAccount.key')
                }
                dica={
                  type === 'anthropic'
                    ? t('settings.addAccount.key.anthropic')
                    : type === 'openai'
                      ? t('settings.addAccount.key.openai')
                      : type === 'compativel'
                        ? t('settings.addAccount.key.compatible')
                        : t('settings.addAccount.key.local')
                }
              >
                <input
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                  type="password"
                  autoComplete="off"
                  className="mono"
                  required={type !== 'local'}
                />
              </Field>
            </>
          )}
          {error && (
            <p className="erro-texto" role="alert">
              {error}
            </p>
          )}
        </form>
      )}
    </Modal>
  )
}
