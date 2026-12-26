import type { AiAccount, InboxHealthServer, Permission } from '@broto/types'
import { useState } from 'react'
import { api } from '../../client/api'
import { go } from '../../client/route'
import { useAppState } from '../../client/store'
import { type Key, useT } from '../../common/i18n'
import { useLoad } from '../../hooks/load'
import { Button, baseHour } from '../../primitives/base'
import { Icon } from '../../primitives/Icon'
import { dinheiro } from '../../primitives/People'
import { useServerUpdate } from './server/Update'

interface Step {
  id: string
  titulo: string
  texto: string
  feito: boolean
  onde: string
  precisa: Permission
}

const ACCOUNT_PROBLEM: Record<AiAccount['estado'], Key | null> = {
  active: null,
  limit: 'settings.overview.problem.limit',
  invalid: 'settings.overview.problem.invalid',
  disabled: 'settings.overview.problem.disabled',
}

export function GeneralView() {
  const { t, plural } = useT()
  const panel = useAppState((e) => e.painel)
  const server = useServerUpdate().estado
  const [accounts, setAccounts] = useState<AiAccount[] | null | undefined>(undefined)
  const [health, setHealth] = useState<InboxHealthServer | null | undefined>(undefined)
  const ws = panel?.workspace.id
  const canAccounts = panel?.permissoes.includes('chaves.ia') ?? false
  const serverOwner = !!server && server.modo !== 'nenhum'
  useLoad(() => {
    if (!ws || !canAccounts) return
    api.contasIa(ws).then(setAccounts, () => setAccounts(null))
  }, [ws, canAccounts])
  useLoad(() => {
    if (!ws || !serverOwner) return
    api.saudeServidor(ws).then(setHealth, () => setHealth(null))
  }, [ws, serverOwner])
  if (!panel || !ws) return null
  const ir = (c: string) => go(`/w/${ws}/settings/${c}`)
  const a = panel.workspace.ajustes

  const steps: Step[] = [
    {
      id: 'ia',
      titulo: t('settings.overview.step.ai.title'),
      texto: t('settings.overview.step.ai.hint'),
      feito: panel.agentes.some((x) => x.provedor !== 'demo'),
      onde: 'ai',
      precisa: 'chaves.ia',
    },
    {
      id: 'pessoas',
      titulo: t('settings.overview.step.people.title'),
      texto: t('settings.overview.step.people.hint'),
      feito: panel.membros.length > 1,
      onde: 'people',
      precisa: 'pessoas.convidar',
    },
    {
      id: 'apps',
      titulo: t('settings.overview.step.apps.title'),
      texto: t('settings.overview.step.apps.hint'),
      feito: panel.conexoes.some((c) => c.estado === 'connected'),
      onde: 'apps/store',
      precisa: 'apps.conectar',
    },
    {
      id: 'maquina',
      titulo: t('settings.overview.step.machine.title'),
      texto: t('settings.overview.step.machine.hint'),
      feito: panel.maquinas.length > 0,
      onde: 'machines',
      precisa: 'maquinas.gerenciar',
    },
    {
      id: 'marca',
      titulo: t('settings.overview.step.brand.title'),
      texto: t('settings.overview.step.brand.hint'),
      feito: Boolean(a.logo || a.simbolo),
      onde: 'workspace',
      precisa: 'workspace.ajustes',
    },
  ]
  const done = steps.filter((p) => p.feito).length

  const accountsWithProblem = (accounts ?? []).filter((c) => ACCOUNT_PROBLEM[c.estado])
  const serverLines = (health?.linhas ?? []).filter((l) => l.estado !== 'ok')
  const u = panel.meuUso

  return (
    <>
      <header className="ajustes-topo">
        <h2>{t('settings.overview.title')}</h2>
        <p className="discreto">{t('settings.overview.hint')}</p>
      </header>

      {done < steps.length && (
        <section className="grupo-ajustes">
          <h3>{t('settings.overview.ready', { feitos: done, total: steps.length })}</h3>
          <div className="barra-progresso" aria-hidden="true">
            <span style={{ width: `${(done / steps.length) * 100}%` }} />
          </div>
          <ul className="passos-prontos">
            {steps.map((p) => (
              <li key={p.id} className={p.feito ? 'feito' : ''}>
                <span className="passo-marca" aria-hidden="true">
                  {p.feito ? <Icon nome="ok" tamanho={13} /> : null}
                </span>
                <span className="passo-texto">
                  <strong>{p.titulo}</strong>
                  <span className="discreto">{p.texto}</span>
                </span>
                {p.feito ? null : panel.permissoes.includes(p.precisa) ? (
                  <Button pequeno onClick={() => ir(p.onde)}>
                    {t('settings.overview.do')}
                  </Button>
                ) : (
                  <span className="discreto pequeno">{t('settings.overview.askManager')}</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="grupo-ajustes">
        <h3>{t('settings.overview.now')}</h3>
        <div className="cartoes-visao">
          <button type="button" className="cartao-visao" onClick={() => ir('ai/usage')}>
            <span className="discreto pequeno">{t('settings.overview.usage.title')}</span>
            <strong>{dinheiro(u.gasto)}</strong>
            <span className="discreto pequeno">
              {u.limite !== null
                ? plural('settings.overview.usage.withLimit', u.pedidos, { limite: dinheiro(u.limite) })
                : plural('settings.overview.usage.noLimit', u.pedidos)}
            </span>
          </button>
          {canAccounts && (
            <button
              type="button"
              className={`cartao-visao ${accountsWithProblem.length ? 'atencao' : ''}`}
              onClick={() => ir('ai')}
            >
              <span className="discreto pequeno">{t('settings.overview.accounts.title')}</span>
              <strong>
                {accounts === undefined
                  ? '…'
                  : accounts === null
                    ? t('settings.overview.accounts.see')
                    : accountsWithProblem.length
                      ? t('settings.overview.accounts.withProblem', { n: accountsWithProblem.length })
                      : t('settings.overview.accounts.ok', { n: accounts.length })}
              </strong>
              <span className="discreto pequeno">
                {accountsWithProblem
                  .slice(0, 2)
                  .map((c) => {
                    const problem = t(ACCOUNT_PROBLEM[c.estado] as Key)
                    return c.estado === 'limit' && c.limiteAte
                      ? t('settings.overview.accounts.lineUntil', {
                          apelido: c.apelido,
                          problema: problem,
                          hora: baseHour(c.limiteAte),
                        })
                      : t('settings.overview.accounts.line', { apelido: c.apelido, problema: problem })
                  })
                  .join(' · ') || t('settings.overview.accounts.fine')}
              </span>
            </button>
          )}
          {serverOwner && (
            <button
              type="button"
              className={`cartao-visao ${serverLines.length ? 'atencao' : ''}`}
              onClick={() => ir('server')}
            >
              <span className="discreto pequeno">{t('settings.overview.server.title')}</span>
              <strong>
                {health === undefined
                  ? '…'
                  : health === null
                    ? t('settings.overview.server.see')
                    : serverLines.length
                      ? t('settings.overview.server.toSee', { n: serverLines.length })
                      : t('settings.overview.server.allGood')}
              </strong>
              <span className="discreto pequeno">
                {serverLines
                  .slice(0, 2)
                  .map((l) => l.titulo)
                  .join(' · ') || `broto.chat ${server?.atual ?? ''}`}
              </span>
            </button>
          )}
        </div>
      </section>
    </>
  )
}
