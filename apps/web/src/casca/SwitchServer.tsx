import type { AppBridge, AppServers } from '@broto/types'
import { type FormEvent, useState } from 'react'
import { t, useT } from '../comum/i18n'
import { useLoad } from '../ganchos/load'
import { Button } from '../primitivas/base'
import { Icon } from '../primitivas/Icon'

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
  dados,
  aberto,
  indo,
  erro,
  endereco,
  aoAbrir,
  aoEscolher,
  aoDigitar,
  aoConectar,
}: {
  dados: AppServers
  aberto: boolean
  indo: string | null
  erro: string
  endereco: string
  aoAbrir: () => void
  aoEscolher: (value: string) => void
  aoDigitar: (t: string) => void
  aoConectar: (e: FormEvent) => void
}) {
  const { t } = useT()
  return (
    <div className={`troca-servidor${aberto ? ' aberto' : ''}`}>
      <button type="button" className="troca-servidor-atual" aria-expanded={aberto} onClick={aoAbrir}>
        <Icon nome={dados.atual === 'local' ? 'computador' : 'globo'} tamanho={14} />
        <span className="troca-servidor-nome">{currentName(dados.atual)}</span>
        <span className="troca-servidor-trocar">{aberto ? t('shell.close') : t('shell.switch.change')}</span>
      </button>
      {aberto && (
        <div className="troca-servidor-painel">
          <ul className="troca-servidor-lista">
            {serverOptions(dados).map((o) => {
              const current = o.valor === dados.atual
              return (
                <li key={o.valor}>
                  <button
                    type="button"
                    className={`troca-servidor-opcao${current ? ' atual' : ''}`}
                    aria-current={current || undefined}
                    disabled={indo !== null}
                    onClick={() => aoEscolher(o.valor)}
                  >
                    <Icon nome={o.valor === 'local' ? 'computador' : 'globo'} tamanho={16} />
                    <span className="troca-servidor-texto">
                      <strong>{o.nome}</strong>
                      <span>
                        {indo === o.valor
                          ? t('shell.switch.connecting')
                          : current
                            ? t('shell.switch.hereNow')
                            : o.detalhe}
                      </span>
                    </span>
                    {current && <Icon nome="ok" tamanho={14} />}
                  </button>
                </li>
              )
            })}
          </ul>
          <form className="troca-servidor-novo" onSubmit={aoConectar}>
            <input
              value={endereco}
              onChange={(e) => aoDigitar(e.target.value)}
              placeholder={t('shell.switch.placeholder')}
              aria-label={t('shell.switch.addressLabel')}
              inputMode="url"
              autoCapitalize="off"
              spellCheck={false}
              disabled={indo !== null}
            />
            <Button type="submit" pequeno disabled={indo !== null || !endereco.trim()}>
              {indo !== null && !serverOptions(dados).some((o) => o.valor === indo)
                ? t('shell.switch.connecting')
                : t('shell.switch.go')}
            </Button>
          </form>
          {erro && (
            <p className="erro-texto" role="alert">
              {erro}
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
      dados={data}
      aberto={open}
      indo={going}
      erro={error}
      endereco={address}
      aoAbrir={() => setOpen(!open)}
      aoEscolher={go}
      aoDigitar={setAddress}
      aoConectar={(e) => {
        e.preventDefault()
        void go(address.trim())
      }}
    />
  )
}
