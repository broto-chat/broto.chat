import type { Agent } from '@broto/types'
import { useState } from 'react'
import { type Chave, useT } from '../../comum/i18n'
import { Broto } from '../../primitivas/Broto'
import { Icone } from '../../primitivas/Icone'
import { Petalas } from './Petalas'

export interface ProntoDoTime {
  ia: boolean
  agente: boolean
}

export const passoAtual = (p: ProntoDoTime) => (!p.ia ? 2 : !p.agente ? 3 : 4)

const CONTAS: [string, Chave, Chave][] = [
  ['claude', 'inbox.first.claude', 'inbox.first.claudeHint'],
  ['chave', 'inbox.first.key', 'inbox.first.keyHint'],
  ['local', 'inbox.first.local', 'inbox.first.localHint'],
]

const PASSOS: { n: number; titulo: Chave; texto: Chave; botao: Chave }[] = [
  { n: 1, titulo: 'inbox.first.workspace', texto: 'inbox.first.workspace', botao: 'inbox.first.later' },
  { n: 2, titulo: 'inbox.first.ai', texto: 'inbox.first.aiHint', botao: 'inbox.first.connect' },
  { n: 3, titulo: 'inbox.first.agent', texto: 'inbox.first.agentHint', botao: 'inbox.first.createAgent' },
  { n: 4, titulo: 'inbox.first.request', texto: 'inbox.first.requestHint', botao: 'inbox.first.openChat' },
]

export function PrimeiroUso({
  workspace,
  mascote,
  pronto,
  segue,
  depois,
}: {
  workspace: string
  mascote: { nome: string; cor: Agent['cor']; agenteId: string }
  pronto: ProntoDoTime
  segue: (passo: number) => void
  depois: () => void
}) {
  const { t } = useT()
  const [conta, setConta] = useState('claude')
  const atual = passoAtual(pronto)
  return (
    <section className="primeiro" aria-labelledby="primeiro-titulo">
      <Petalas />
      <div className="primeiro-coluna">
        <Broto cor={mascote.cor} agenteId={mascote.agenteId} estado="idle" tamanho={128} seguir />
        <header>
          <h1 id="primeiro-titulo">{t('inbox.first.title')}</h1>
          <p>{t('inbox.first.subtitle', { name: mascote.nome })}</p>
        </header>
        <ol>
          {PASSOS.map((p) => {
            const feito = p.n < atual
            const aberto = p.n === atual
            return (
              <li
                key={p.n}
                className={feito ? 'feito' : aberto ? 'atual' : ''}
                aria-current={aberto ? 'step' : undefined}
              >
                <div className="primeiro-linha">
                  <span className="primeiro-n" aria-hidden="true">
                    {feito ? <Icone nome="ok" tamanho={14} /> : p.n}
                  </span>
                  <span className="primeiro-textos">
                    <strong>{t(p.titulo)}</strong>
                    {aberto && <span>{t(p.texto)}</span>}
                  </span>
                  {p.n === 1 && <span className="primeiro-ws">{workspace}</span>}
                </div>
                {aberto && p.n === 2 && (
                  <fieldset className="primeiro-contas" aria-label={t('inbox.first.kind')}>
                    {CONTAS.map(([id, nome, texto]) => (
                      <button key={id} type="button" aria-pressed={conta === id} onClick={() => setConta(id)}>
                        <strong>{t(nome)}</strong>
                        <span>{t(texto)}</span>
                      </button>
                    ))}
                  </fieldset>
                )}
                {aberto && (
                  <button type="button" className="primeiro-segue" onClick={() => segue(p.n)}>
                    {t(p.botao)}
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
