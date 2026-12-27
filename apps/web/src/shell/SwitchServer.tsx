import type { AppBridge, AppServers } from '@broto/types'
import { type FormEvent, useState } from 'react'
import { t, useT } from '../common/i18n'
import { useLoad } from '../hooks/load'
import { Button } from '../primitives/base'
import { Icon } from '../primitives/Icon'

export const serverBridge = () => (window as unknown as { brotoApp?: AppBridge }).brotoApp?.servidor ?? null

export interface ServerOption {
  valor: string
  nome: string
  detalhe: string
}

export const withoutProtocol = (e: string) => e.replace(/^https?:\/\//, '')

export function serverOptions(d: AppServers): ServerOption[] {
  return [
    { valor: 'local', nome: t('shell.switch.thisComputer'), detalhe: t('shell.switch.dataHere') },
    ...d.lista.map((e) => ({ valor: e, nome: withoutProtocol(e), detalhe: t('shell.switch.server') })),
  ]
}

export function currentName(current: string | null) {
  if (current === 'local') return t('shell.switch.thisComputer')
  return current ? withoutProtocol(current) : t('shell.switch.elsewhere')
}

export function SwitchServerView({
  data,
  open: aberto,
  navigating,
  error,
  address,
  onOpen,
  onChoose,
  onType,
  onConnect,
}: {
  data: AppServers
  open: boolean
  navigating: string | null
  error: string
  address: string
  onOpen: () => void
  onChoose: (value: string) => void
  onType: (t: string) => void
  onConnect: (e: FormEvent) => void
}) {
  const { t } = useT()
  return (
    <div className={`troca-servidor${aberto ? ' aberto' : ''}`}>
      <button type="button" className="troca-servidor-atual" aria-expanded={aberto} onClick={onOpen}>
        <Icon name={data.atual === 'local' ? 'computador' : 'globo'} size={14} />
        <span className="troca-servidor-nome">{currentName(data.atual)}</span>
        <span className="troca-servidor-trocar">{aberto ? t('shell.close') : t('shell.switch.change')}</span>
      </button>
      {aberto && (
        <div className="troca-servidor-painel">
          <ul className="troca-servidor-lista">
            {serverOptions(data).map((o) => {
              const current = o.valor === data.atual
              return (
                <li key={o.valor}>
                  <button
                    type="button"
                    className={`troca-servidor-opcao${current ? ' atual' : ''}`}
                    aria-current={current || undefined}
                    disabled={navigating !== null}
                    onClick={() => onChoose(o.valor)}
                  >
                    <Icon name={o.valor === 'local' ? 'computador' : 'globo'} size={16} />
                    <span className="troca-servidor-texto">
                      <strong>{o.nome}</strong>
                      <span>
                        {navigating === o.valor
                          ? t('shell.switch.connecting')
                          : current
                            ? t('shell.switch.hereNow')
                            : o.detalhe}
                      </span>
                    </span>
                    {current && <Icon name="ok" size={14} />}
                  </button>
                </li>
              )
            })}
          </ul>
          <form className="troca-servidor-novo" onSubmit={onConnect}>
            <input
              value={address}
              onChange={(e) => onType(e.target.value)}
              placeholder={t('shell.switch.placeholder')}
              aria-label={t('shell.switch.addressLabel')}
              inputMode="url"
              autoCapitalize="off"
              spellCheck={false}
              disabled={navigating !== null}
            />
            <Button type="submit" pequeno disabled={navigating !== null || !address.trim()}>
              {navigating !== null && !serverOptions(data).some((o) => o.valor === navigating)
                ? t('shell.switch.connecting')
                : t('shell.switch.go')}
            </Button>
          </form>
          {error && (
            <p className="erro-texto" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

export function SwitchServer() {
  const { t } = useT()
  const [data, setData] = useState<AppServers | null>(null)
  const [open, setOpen] = useState(false)
  const [going, setGoing] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [address, setAddress] = useState('')

  useLoad(
    (alive) =>
      serverBridge()
        ?.lista()
        .then((d) => alive() && setData(d))
        .catch(() => {}),
    [],
  )

  if (!data) return null
  const go = async (value: string) => {
    const p = serverBridge()
    if (!p || value === data.atual) return
    setError('')
    setGoing(value)
    try {
      const r = await p.troca(value)
      if (!r.ok) setError(r.erro ?? t('shell.switch.failed'))
    } catch (x) {
      setError((x as Error).message || t('shell.switch.failed'))
    } finally {
      setGoing(null)
    }
  }
  return (
    <SwitchServerView
      data={data}
      open={open}
      navigating={going}
      error={error}
      address={address}
      onOpen={() => setOpen(!open)}
      onChoose={go}
      onType={setAddress}
      onConnect={(e) => {
        e.preventDefault()
        void go(address.trim())
      }}
    />
  )
}
