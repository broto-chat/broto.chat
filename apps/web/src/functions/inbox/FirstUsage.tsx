import type { Agent, DemoPending } from '@broto/types'
import { useState } from 'react'
import { demoMissingText } from '../../common/demoMissing'
import { type Key, useT } from '../../common/i18n'
import { Broto } from '../../primitives/Broto'
import { Icon } from '../../primitives/Icon'
import { Petals } from './Petals'

export interface TeamReady {
  ia: boolean
  agente: boolean
  pendente?: DemoPending | null
}

export const currentStep = (p: TeamReady) => (!p.ia ? 2 : !p.agente ? 3 : 4)

const ACCOUNTS: [string, Key, Key][] = [
  ['claude', 'inbox.first.claude', 'inbox.first.claudeHint'],
  ['chave', 'inbox.first.key', 'inbox.first.keyHint'],
  ['local', 'inbox.first.local', 'inbox.first.localHint'],
]

const STEPS: { n: number; titulo: Key; texto: Key; botao: Key }[] = [
  { n: 1, titulo: 'inbox.first.workspace', texto: 'inbox.first.workspace', botao: 'inbox.first.later' },
  { n: 2, titulo: 'inbox.first.ai', texto: 'inbox.first.aiHint', botao: 'inbox.first.connect' },
  { n: 3, titulo: 'inbox.first.agent', texto: 'inbox.first.agentHint', botao: 'inbox.first.createAgent' },
  { n: 4, titulo: 'inbox.first.request', texto: 'inbox.first.requestHint', botao: 'inbox.first.openChat' },
]

export function FirstUsage({
  workspace,
  mascot,
  ready,
  onFollow,
  onLater: depois,
}: {
  workspace: string
  mascot: { nome: string; cor: Agent['cor']; agenteId: string }
  ready: TeamReady
  onFollow: (step: number) => void
  onLater: () => void
}) {
  const { t } = useT()
  const [account, setAccount] = useState('claude')
  const current = currentStep(ready)
  return (
    <section className="primeiro" aria-labelledby="primeiro-titulo">
      <Petals />
      <div className="primeiro-coluna">
        <Broto color={mascot.cor} agentId={mascot.agenteId} state="idle" size={128} follow />
        <header>
          <h1 id="primeiro-titulo">{t('inbox.first.title')}</h1>
          <p>{t('inbox.first.subtitle', { name: mascot.nome })}</p>
        </header>
        <ol>
          {STEPS.map((p) => {
            const done = p.n < current
            const open = p.n === current
            return (
              <li
                key={p.n}
                className={done ? 'feito' : open ? 'atual' : ''}
                aria-current={open ? 'step' : undefined}
              >
                <div className="primeiro-linha">
                  <span className="primeiro-n" aria-hidden="true">
                    {done ? <Icon name="ok" size={14} /> : p.n}
                  </span>
                  <span className="primeiro-textos">
                    <strong>{t(p.titulo)}</strong>
                    {open && (
                      <span>
                        {p.n === 2 && ready.pendente ? demoMissingText(t, ready.pendente) : t(p.texto)}
                      </span>
                    )}
                  </span>
                  {p.n === 1 && <span className="primeiro-ws">{workspace}</span>}
                </div>
                {open && p.n === 2 && !ready.pendente && (
                  <fieldset className="primeiro-contas" aria-label={t('inbox.first.kind')}>
                    {ACCOUNTS.map(([id, nome, text]) => (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={account === id}
                        onClick={() => setAccount(id)}
                      >
                        <strong>{t(nome)}</strong>
                        <span>{t(text)}</span>
                      </button>
                    ))}
                  </fieldset>
                )}
                {open && (
                  <button type="button" className="primeiro-segue" onClick={() => onFollow(p.n)}>
                    {t(
                      p.n === 2 && ready.pendente
                        ? ready.pendente.missing === 'model'
                          ? 'inbox.first.chooseModel'
                          : 'inbox.first.seeAccount'
                        : p.botao,
                    )}
                  </button>
                )}
              </li>
            )
          })}
        </ol>
        <button type="button" className="link-botao" onClick={depois}>
          {t('inbox.first.later')}
        </button>
      </div>
    </section>
  )
}
