import type { AiAccount } from '@broto/types'
import { type FormEvent, useRef, useState } from 'react'
import { type CodexLogin, codex } from '../../client/codex'
import { useT } from '../../common/i18n'
import { useCancelInputOnExit } from '../../hooks/accounts'
import { useInterval } from '../../hooks/teamPackage'
import { Button, Field, Segmented } from '../../primitives/base'
import { Icon } from '../../primitives/Icon'
import { Modal } from '../../primitives/Modal'

type Mode = 'chatgpt' | 'chave'

export function AddCodexAccount({
  ws,
  fecha,
  pronta,
  reentra,
  volta,
}: {
  ws: string
  fecha: () => void
  pronta: (c: AiAccount) => void
  reentra?: AiAccount | undefined
  volta?: (() => void) | undefined
}) {
  const { t } = useT()
  const [mode, setMode] = useState<Mode>('chatgpt')
  const [nickname, setNickname] = useState('')
  const [key, setKey] = useState('')
  const [input, setInput] = useState<CodexLogin | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const openItem = useRef<string | null>(null)
  useCancelInputOnExit(ws, (w) => {
    if (openItem.current) void codex.cancela(w, openItem.current).catch(() => {})
  })
  useInterval(
    () =>
      input &&
      codex
        .entrada(ws, input.id)
        .then((e) => {
          setInput(e)
          if (e.estado === 'falhou' || e.estado === 'expirou') {
            openItem.current = null
            setError(e.erro ?? t('settings.codex.failed'))
          }
        })
        .catch(() => {}),
    input?.estado === 'esperando' ? 2000 : null,
  )

  const getCode = async () => {
    setError('')
    setBusy(true)
    try {
      const e = await codex.entra(ws, reentra?.id)
      openItem.current = e.id
      setInput(e)
      window.open(e.url, '_blank', 'noopener')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const copy = async () => {
    if (!input) return
    await navigator.clipboard.writeText(input.codigo).catch(() => {})
    setCopied(true)
  }
  const send = async (ev: FormEvent) => {
    ev.preventDefault()
    setError('')
    setBusy(true)
    try {
      let account: AiAccount
      if (mode === 'chave') account = await codex.criaPorChave(ws, nickname.trim() || 'Codex', key.trim())
      else {
        if (!input) return
        account = await codex.conclui(ws, input.id, nickname.trim() || undefined)
        openItem.current = null
      }
      pronta(account)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const entered = input?.estado === 'pronta'
  const canSend = mode === 'chave' ? Boolean(key.trim()) : entered
  return (
    <Modal
      titulo={
        reentra ? t('settings.codex.signInAgain', { apelido: reentra.apelido }) : t('settings.codex.title')
      }
      texto={reentra ? undefined : t('settings.codex.hint')}
      fecha={fecha}
      largura="medio"
      rodape={
        <>
          <Button tipo="fantasma" onClick={volta ?? fecha}>
            {volta ? t('settings.codex.back') : t('settings.codex.cancel')}
          </Button>
          <Button tipo="principal" type="submit" form="adiciona-codex" disabled={!canSend || busy}>
            {busy ? t('settings.codex.checking') : t('settings.codex.connect')}
          </Button>
        </>
      }
    >
      <form id="adiciona-codex" className="pilha" onSubmit={send}>
        {!reentra && (
          <Segmented
            rotulo={t('settings.codex.how')}
            valor={mode}
            opcoes={[
              { valor: 'chatgpt', texto: t('settings.codex.mode.chatgpt') },
              { valor: 'chave', texto: t('settings.codex.mode.key') },
            ]}
            muda={(v) => {
              setMode(v)
              setError('')
            }}
          />
        )}
        {!reentra && (
          <Field rotulo={t('settings.codex.name')} dica={t('settings.codex.name.hint')}>
            <input
              value={nickname}
              maxLength={80}
              onChange={(e) => setNickname(e.target.value)}
              placeholder={t('settings.codex.name.placeholder')}
            />
          </Field>
        )}
        {mode === 'chave' ? (
          <Field rotulo={t('settings.codex.mode.key')} dica={t('settings.codex.key.hint')}>
            <input
              type="password"
              value={key}
              autoComplete="off"
              onChange={(e) => setKey(e.target.value)}
              placeholder={t('settings.codex.key.placeholder')}
            />
          </Field>
        ) : (
          <ol className="passos-entrada">
            <li>
              <span>{t('settings.codex.step1')}</span>
              <Button pequeno onClick={getCode} disabled={busy || entered}>
                {input ? t('settings.codex.getAnother') : t('settings.codex.getCode')}
              </Button>
            </li>
            {input && (
              <li>
                <span>{t('settings.codex.step2')}</span>
                <span className="codigo-entrada">
                  <strong>{input.codigo}</strong>
                  <Button pequeno tipo="fantasma" onClick={copy}>
                    {copied ? t('settings.codex.copied') : t('settings.codex.copy')}
                  </Button>
                  <a href={input.url} target="_blank" rel="noopener noreferrer" className="link-botao">
                    {t('settings.codex.openPage')}
                  </a>
                </span>
              </li>
            )}
            {input && (
              <li role="status">
                {entered ? (
                  <span>
                    <Icon nome="ok" tamanho={14} /> {t('settings.codex.signedIn')}
                  </span>
                ) : (
                  <span className="discreto">
                    <span className="girando pequeno" aria-hidden="true" /> {t('settings.codex.waiting')}
                  </span>
                )}
              </li>
            )}
          </ol>
        )}
        <p className="discreto pequeno">
          <Icon nome="cadeado" tamanho={12} /> {t('settings.codex.privacy')}
        </p>
        {error && (
          <p className="erro-texto pequeno" role="alert">
            {error}
          </p>
        )}
      </form>
    </Modal>
  )
}
