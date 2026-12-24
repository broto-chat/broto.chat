import type { Agent as Ag, AiAccount, Provider } from '@broto/types'
import { useState } from 'react'
import { api, type Provedores } from '../../cliente/api'
import type { ProvedoresComCodex } from '../../cliente/codex'
import { recarrega, useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { nomeDoModelo } from '../../comum/Modelo'
import { useCarrega } from '../../ganchos/carga'
import { Segmentado } from '../../primitivas/base'
import { Escolha } from '../../primitivas/Escolha'
import { Icone } from '../../primitivas/Icone'
import { Salvar, useSalva } from './comum'

export function CerebroAba({ agente }: { agente: Ag }) {
  const { t, plural } = useT()
  const ws = useEstado((e) => e.ws) as string
  const provedores = useEstado((e) => e.painel?.provedores)
  const [prov, setProv] = useState<Provedores | null>(null)
  const [contas, setContas] = useState<AiAccount[]>([])
  const { salva, estado } = useSalva(agente)
  useCarrega(() => {
    api
      .provedores(ws)
      .then(setProv)
      .catch(() => {})
    api
      .contasIa(ws)
      .then((cs) => setContas(cs.filter((c) => !c.removidaEm)))
      .catch(() => {})
  }, [ws])
  const contasDe = (p: Provider) => contas.filter((c) => c.provedor === p && c.estado !== 'disabled')
  const status = (p: Provider) => {
    const n = contasDe(p).length
    if (n) return plural('agent.brain.status.accounts', n)
    if (!prov) return ''
    if (p === 'ollama')
      return prov.ollama.ligado
        ? t('agent.brain.status.ollamaOn', { n: prov.ollama.modelos.length })
        : t('agent.brain.status.ollamaOff')
    if (p === 'claude-code')
      return prov.claudeCode.instalado
        ? t('agent.brain.status.installed')
        : t('agent.brain.status.notInstalled')
    if (p === 'codex')
      return (prov as ProvedoresComCodex).codex?.instalado
        ? t('agent.brain.status.installed')
        : t('agent.brain.status.notInstalled')
    if (p === 'anthropic')
      return prov.segredos.some((s) => s.nome === 'ANTHROPIC_API_KEY' && (s.guardado || s.noAmbiente))
        ? t('agent.brain.status.keySet')
        : t('agent.brain.status.keyMissing')
    if (p === 'openai')
      return prov.segredos.some((s) => s.nome === 'OPENAI_API_KEY' && (s.guardado || s.noAmbiente))
        ? t('agent.brain.status.keySet')
        : t('agent.brain.status.keyMissing')
    return t('agent.brain.status.keywords')
  }
  const modelos = (p: Provider) =>
    p === 'ollama' && prov?.ollama.modelos.length
      ? prov.ollama.modelos
      : (provedores?.find((x) => x.id === p)?.modelos ?? [])
  return (
    <div className="pf-grade">
      <div className="pf-lado estreito provedores">
        <section className="pf-secao">
          <div className="pf-titulo">
            <h2>{t('agent.brain.thinksFor', { name: agente.nome })}</h2>
            <Salvar {...estado} />
          </div>
          <div className="pf-lista">
            {provedores?.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={agente.provedor === p.id}
                className="pf-item provedor"
                onClick={() =>
                  salva({ provedor: p.id, modelo: modelos(p.id)[0] ?? p.modelos[0] ?? '', contaIaId: null })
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
                  {agente.provedor === p.id && <Icone nome="ok" tamanho={12} />}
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
              <Escolha
                rotulo={t('agent.brain.model')}
                valor={agente.modelo}
                opcoes={[...new Set([agente.modelo, ...modelos(agente.provedor)])].map((m) => ({
                  valor: m,
                  rotulo: nomeDoModelo(agente.provedor, m),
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
              <Segmentado
                rotulo={t('agent.brain.effort')}
                valor={agente.esforco}
                opcoes={[
                  { valor: 'low', texto: t('agent.brain.effort.low') },
                  { valor: 'medium', texto: t('agent.brain.effort.medium') },
                  { valor: 'high', texto: t('agent.brain.effort.high') },
                ]}
                muda={(v) => salva({ esforco: v })}
              />
            </div>
            {contasDe(agente.provedor).length > 0 && (
              <div className="pf-ajuste">
                <span className="pf-item-textos">
                  <span>{t('agent.brain.account.title')}</span>
                  <small>{t('agent.brain.account.short')}</small>
                </span>
                <Escolha
                  rotulo={t('agent.brain.account.title')}
                  valor={agente.contaIaId ?? ''}
                  opcoes={[
                    {
                      valor: '',
                      rotulo: t('agent.brain.account.auto'),
                      sub: t('agent.brain.account.autoSub'),
                    },
                    ...contasDe(agente.provedor).map((c) => ({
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
                    provider: provedores?.find((p) => p.id === agente.provedor)?.nome ?? agente.provedor,
                  })}
                </small>
              </span>
              <Escolha
                rotulo={t('agent.brain.backup.title')}
                valor={agente.reserva ? `${agente.reserva.provedor}|${agente.reserva.modelo}` : ''}
                opcoes={[
                  { valor: '', rotulo: t('agent.brain.backup.none') },
                  ...(provedores ?? []).flatMap((p) =>
                    modelos(p.id)
                      .filter((m) => !(p.id === agente.provedor && m === agente.modelo))
                      .map((m) => ({ valor: `${p.id}|${m}`, rotulo: nomeDoModelo(p.id, m), grupo: p.nome })),
                  ),
                ]}
                muda={(v) => {
                  const [p, m] = v.split('|')
                  salva({ reserva: p && m ? { provedor: p as Provider, modelo: m } : null })
                }}
              />
            </div>
            <LimiteDeGasto agente={agente} />
          </div>
        </section>
        <Principal agente={agente} />
      </div>
    </div>
  )
}

function LimiteDeGasto({ agente }: { agente: Ag }) {
  const { t } = useT()
  const { salva, estado } = useSalva(agente)
  const [valor, setValor] = useState(agente.limiteMensal === null ? '' : String(agente.limiteMensal))
  const n = Number(valor.replace(',', '.'))
  const valido = valor === '' || (Number.isFinite(n) && n > 0)
  const mudou = valor === '' ? agente.limiteMensal !== null : n !== agente.limiteMensal
  return (
    <form
      className="pf-ajuste"
      onSubmit={(e) => {
        e.preventDefault()
        if (valido) salva({ limiteMensal: valor === '' ? null : n })
      }}
    >
      <span className="pf-item-textos">
        <span>{t('agent.brain.limit.title')}</span>
        <small>{t('agent.brain.limit.short', { name: agente.nome })}</small>
      </span>
      <Salvar {...estado} />
      {mudou && (
        <button type="submit" className="tm-btn mini" disabled={!valido}>
          {t('agent.common.save')}
        </button>
      )}
      <span className="pf-fraco">{t('agent.brain.limit.currency')}</span>
      <input
        inputMode="decimal"
        value={valor}
        onChange={(e) => setValor(e.target.value)}
        placeholder={t('agent.brain.limit.placeholder')}
        className="pf-limite"
        aria-label={t('agent.brain.limit.label')}
        aria-invalid={!valido}
      />
    </form>
  )
}

function Principal({ agente }: { agente: Ag }) {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  if (!painel) return null
  const ws = painel.workspace
  const eh = ws.ajustes.principalId === agente.id
  const atual = painel.agentes.find((a) => a.id === ws.ajustes.principalId)
  return (
    <div className="pf-principal-agente">
      <strong>{t('agent.brain.main.title')}</strong>
      <span>{atual ? t('agent.brain.main.today', { name: atual.nome }) : t('agent.brain.main.none')}</span>
      <span className="tm-folga" />
      {!eh && (
        <button
          type="button"
          className="tm-btn mini"
          onClick={() => api.ajusta(ws.id, { ajustes: { principalId: agente.id } }).then(() => recarrega())}
        >
          {t('agent.brain.main.make', { name: agente.nome })}
        </button>
      )}
    </div>
  )
}
