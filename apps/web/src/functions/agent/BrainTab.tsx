import type { Agent as Ag, AiAccount, Provider } from '@broto/types'
import { useState } from 'react'
import { api, type Providers } from '../../client/api'
import type { ProvidersWithCodex } from '../../client/codex'
import { reload, useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { modelName } from '../../common/Model'
import { useLoad } from '../../hooks/load'
import { Segmented } from '../../primitives/base'
import { Choice } from '../../primitives/Choice'
import { Icon } from '../../primitives/Icon'
import { Save, useSave } from './common'

export function BrainTab({ agente, readOnly }: { agente: Ag; readOnly: boolean }) {
  const { t, plural } = useT()
  const ws = useAppState((e) => e.ws) as string
  const providers = useAppState((e) => e.painel?.provedores)
  const [provider, setProvider] = useState<Providers | null>(null)
  const [accounts, setAccounts] = useState<AiAccount[]>([])
  const { salva, estado } = useSave(agente)
  useLoad(() => {
    api
      .provedores(ws)
      .then(setProvider)
      .catch(() => {})
    api
      .contasIa(ws)
      .then((cs) => setAccounts(cs.filter((c) => !c.removidaEm)))
      .catch(() => {})
  }, [ws])
  const accountsOf = (p: Provider) => accounts.filter((c) => c.provedor === p && c.estado !== 'disabled')
  const status = (p: Provider) => {
    const n = accountsOf(p).length
    if (n) return plural('agent.brain.status.accounts', n)
    if (!provider) return ''
    if (p === 'ollama')
      return provider.ollama.ligado
        ? t('agent.brain.status.ollamaOn', { n: provider.ollama.modelos.length })
        : t('agent.brain.status.ollamaOff')
    if (p === 'claude-code')
      return provider.claudeCode.instalado
        ? t('agent.brain.status.installed')
        : t('agent.brain.status.notInstalled')
    if (p === 'codex')
      return (provider as ProvidersWithCodex).codex?.instalado
        ? t('agent.brain.status.installed')
        : t('agent.brain.status.notInstalled')
    if (p === 'anthropic')
      return provider.segredos.some((s) => s.nome === 'ANTHROPIC_API_KEY' && (s.guardado || s.noAmbiente))
        ? t('agent.brain.status.keySet')
        : t('agent.brain.status.keyMissing')
    if (p === 'openai')
      return provider.segredos.some((s) => s.nome === 'OPENAI_API_KEY' && (s.guardado || s.noAmbiente))
        ? t('agent.brain.status.keySet')
        : t('agent.brain.status.keyMissing')
    return t('agent.brain.status.keywords')
  }
  const models = (p: Provider) =>
    p === 'ollama' && provider?.ollama.modelos.length
      ? provider.ollama.modelos
      : (providers?.find((x) => x.id === p)?.modelos ?? [])
  return (
    <div className="pf-grade">
      <div className="pf-lado estreito provedores">
        <section className="pf-secao">
          <div className="pf-titulo">
            <h2>{t('agent.brain.thinksFor', { name: agente.nome })}</h2>
            <Save {...estado} />
          </div>
          <div className="pf-lista">
            {providers?.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={agente.provedor === p.id}
                className="pf-item provedor"
                disabled={readOnly}
                onClick={() =>
                  salva({ provedor: p.id, modelo: models(p.id)[0] ?? p.modelos[0] ?? '', contaIaId: null })
                }
              >
                <span className="pf-letra" aria-hidden="true">
                  {p.nome.slice(0, 1)}
                </span>
                <span className="pf-item-textos">
                  <span>{p.nome}</span>
                  <small>
                    {[p.local && !p.nome.includes('(') ? t('agent.brain.local') : '', status(p.id)]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </span>
                <span className="pf-marca" aria-hidden="true">
                  {agente.provedor === p.id && <Icon nome="ok" tamanho={12} />}
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>
      <div className="pf-principal">
        <section className="pf-secao">
          <h2>{t('agent.brain.settings')}</h2>
          <div className="pf-lista">
            <div className="pf-ajuste">
              <span className="pf-item-textos">
                <span>{t('agent.brain.model')}</span>
              </span>
              <Choice
                desativado={readOnly}
                rotulo={t('agent.brain.model')}
                valor={agente.modelo}
                opcoes={[...new Set([agente.modelo, ...models(agente.provedor)])].map((m) => ({
                  valor: m,
                  rotulo: modelName(agente.provedor, m),
                  sub: m,
                }))}
                muda={(m) => salva({ modelo: m })}
              />
            </div>
            <div className="pf-ajuste">
              <span className="pf-item-textos">
                <span>{t('agent.brain.effort')}</span>
                <small>{t('agent.brain.effortHint')}</small>
              </span>
              <Segmented
                rotulo={t('agent.brain.effort')}
                valor={agente.esforco}
                opcoes={[
                  { valor: 'low', texto: t('agent.brain.effort.low') },
                  { valor: 'medium', texto: t('agent.brain.effort.medium') },
                  { valor: 'high', texto: t('agent.brain.effort.high') },
                ]}
                muda={(v) => salva({ esforco: v })}
                desligado={readOnly}
              />
            </div>
            {accountsOf(agente.provedor).length > 0 && (
              <div className="pf-ajuste">
                <span className="pf-item-textos">
                  <span>{t('agent.brain.account.title')}</span>
                  <small>{t('agent.brain.account.short')}</small>
                </span>
                <Choice
                  desativado={readOnly}
                  rotulo={t('agent.brain.account.title')}
                  valor={agente.contaIaId ?? ''}
                  opcoes={[
                    {
                      valor: '',
                      rotulo: t('agent.brain.account.auto'),
                      sub: t('agent.brain.account.autoSub'),
                    },
                    ...accountsOf(agente.provedor).map((c) => ({
                      valor: c.id,
                      rotulo: c.apelido,
                      ...(c.plano ? { sub: c.plano } : {}),
                    })),
                  ]}
                  muda={(id) => salva({ contaIaId: id || null })}
                />
              </div>
            )}
            <div className="pf-ajuste">
              <span className="pf-item-textos">
                <span>{t('agent.brain.backup.title')}</span>
                <small>
                  {t('agent.brain.backup.short', {
                    provider: providers?.find((p) => p.id === agente.provedor)?.nome ?? agente.provedor,
                  })}
                </small>
              </span>
              <Choice
                desativado={readOnly}
                rotulo={t('agent.brain.backup.title')}
                valor={agente.reserva ? `${agente.reserva.provedor}|${agente.reserva.modelo}` : ''}
                opcoes={[
                  { valor: '', rotulo: t('agent.brain.backup.none') },
                  ...(providers ?? []).flatMap((p) =>
                    models(p.id)
                      .filter((m) => !(p.id === agente.provedor && m === agente.modelo))
                      .map((m) => ({ valor: `${p.id}|${m}`, rotulo: modelName(p.id, m), grupo: p.nome })),
                  ),
                ]}
                muda={(v) => {
                  const [p, m] = v.split('|')
                  salva({ reserva: p && m ? { provedor: p as Provider, modelo: m } : null })
                }}
              />
            </div>
            <SpentLimit agente={agente} readOnly={readOnly} />
          </div>
        </section>
        <Main agente={agente} />
      </div>
    </div>
  )
}

function SpentLimit({ agente, readOnly }: { agente: Ag; readOnly: boolean }) {
  const { t } = useT()
  const { salva, estado } = useSave(agente)
  const [value, setValue] = useState(agente.limiteMensal === null ? '' : String(agente.limiteMensal))
  const n = Number(value.replace(',', '.'))
  const valid = value === '' || (Number.isFinite(n) && n > 0)
  const changed = value === '' ? agente.limiteMensal !== null : n !== agente.limiteMensal
  return (
    <form
      className="pf-ajuste"
      onSubmit={(e) => {
        e.preventDefault()
        if (valid) salva({ limiteMensal: value === '' ? null : n })
      }}
    >
      <span className="pf-item-textos">
        <span>{t('agent.brain.limit.title')}</span>
        <small>{t('agent.brain.limit.short', { name: agente.nome })}</small>
      </span>
      <Save {...estado} />
      {changed && (
        <button type="submit" className="tm-btn mini" disabled={!valid}>
          {t('agent.common.save')}
        </button>
      )}
      <span className="pf-fraco">{t('agent.brain.limit.currency')}</span>
      <input
        inputMode="decimal"
        value={value}
        readOnly={readOnly}
        onChange={(e) => setValue(e.target.value)}
        placeholder={t('agent.brain.limit.placeholder')}
        className="pf-limite"
        aria-label={t('agent.brain.limit.label')}
        aria-invalid={!valid}
      />
    </form>
  )
}

function Main({ agente }: { agente: Ag }) {
  const { t } = useT()
  const panel = useAppState((e) => e.painel)
  if (!panel) return null
  const ws = panel.workspace
  const is = ws.ajustes.principalId === agente.id
  const current = panel.agentes.find((a) => a.id === ws.ajustes.principalId)
  return (
    <div className="pf-principal-agente">
      <strong>{t('agent.brain.main.title')}</strong>
      <span>
        {current ? t('agent.brain.main.today', { name: current.nome }) : t('agent.brain.main.none')}
      </span>
      <span className="tm-folga" />
      {!is && panel.permissoes.includes('workspace.ajustes') && (
        <button
          type="button"
          className="tm-btn mini"
          onClick={() => api.ajusta(ws.id, { ajustes: { principalId: agente.id } }).then(() => reload())}
        >
          {t('agent.brain.main.make', { name: agente.nome })}
        </button>
      )}
    </div>
  )
}
