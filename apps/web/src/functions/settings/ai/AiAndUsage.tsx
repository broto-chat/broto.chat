import {
  type Agent,
  type AiAccount,
  type AiAccountUsage,
  type Effort,
  type MovedAgent,
  PROVIDERS,
  type Provider,
} from '@broto/types'
import { useCallback, useRef, useState } from 'react'
import { api, type Providers } from '../../../client/api'
import type { ProvidersWithCodex } from '../../../client/codex'
import { go } from '../../../client/route'
import { reload, useAppState } from '../../../client/store'
import { type Key, useT } from '../../../common/i18n'
import { modelName } from '../../../common/Model'
import { useFocus } from '../../../hooks/dom'
import { useLoad } from '../../../hooks/load'
import { Broto } from '../../../primitives/Broto'
import { Button, IconButton, Label, when } from '../../../primitives/base'
import { Choice, type Option } from '../../../primitives/Choice'
import { Icon } from '../../../primitives/Icon'
import { hasLogo, Logo } from '../../../primitives/Logo'
import { Menu } from '../../../primitives/Menu'
import { noticesNotify } from '../../../primitives/Notices'
import { Recolhivel } from '../../../primitives/Recolhivel'
import { Failure, Skeleton } from '../../../primitives/States'
import { AddAccount } from '../AddAccount'
import { ClaudeSection } from '../ClaudeSection'
import { LocalModels } from '../LocalModels'
import { Usage } from '../Settings'
import { SettingsTabs, SettingsTop } from '../SettingsTop'
import { MonthSummary } from '../UsageSection'
import { AccountUsage } from './AccountUsage'
import { AccountBadge, accountDetail } from './accounts'
import { ClaudeCodeVersion } from './ClaudeCodeVersion'
import { DemoBanner } from './DemoBanner'
import { InstallCodex } from './InstallCodex'
import { loadState } from './loadState'
import { arrowForFocar } from './orderFocus'
import { PlanMeter } from './PlanMeter'
import { ProvidersSummary } from './ProvidersSummary'
import type { ListProvider } from './providerCount'
import { SpokenVoice } from './SpokenVoice'
import { VoiceDictionary, VoiceSection } from './VoiceSection'

const AI: Record<string, { nome: string | Key; cor: string; letra: string }> = {
  'claude-code': { nome: 'Claude', cor: '#d97757', letra: 'C' },
  get codex() {
    return { ...(AI.openai as { cor: string }), nome: 'Codex', letra: 'X' }
  },
  anthropic: { nome: 'settings.ai.provider.anthropic', cor: '#d97757', letra: 'A' },
  openai: { nome: 'OpenAI', cor: '#10a37f', letra: 'O' },
  ollama: { nome: 'settings.ai.provider.local', cor: '#a3a3a3', letra: 'L' },
  demo: { nome: 'settings.ai.provider.demo', cor: '#9d80f0', letra: 'D' },
}

const aiName = (t: (c: Key) => string, id: string): string | undefined => {
  const n = AI[id]?.nome
  return n?.startsWith('settings.') ? t(n as Key) : n
}

function LogoAi({ provedor, tamanho = 34 }: { provedor: string; tamanho?: number }) {
  const ai = AI[provedor] ?? { cor: '#9d80f0', letra: '?' }
  return (
    <span
      className="icone-app"
      style={{ width: tamanho, height: tamanho, '--cor-app': ai.cor } as never}
      aria-hidden="true"
    >
      {hasLogo(provedor) ? <Logo id={provedor} tamanho={Math.round(tamanho * 0.55)} /> : ai.letra}
    </span>
  )
}

const enterByLogin = (c: AiAccount) => c.provedor === 'claude-code' || (c.provedor === 'codex' && !c.ultimos4)

function whoThink(account: AiAccount, accounts: AiAccount[], agents: Agent[]): Agent[] {
  const first = accounts.find(
    (x) =>
      x.provedor === account.provedor && !x.removidaEm && (x.estado === 'active' || x.estado === 'limit'),
  )
  return agents.filter(
    (a) =>
      a.contaIaId === account.id ||
      (!a.contaIaId &&
        a.provedor === account.provedor &&
        first?.id === account.id &&
        account.provedor !== 'ollama'),
  )
}

const names = (t: ReturnType<typeof useT>['t'], as: Agent[]) =>
  as.length === 0
    ? t('settings.ai.accounts.nobody')
    : t(as.length === 1 ? 'settings.ai.accounts.thinks.one' : 'settings.ai.accounts.thinks.other', {
        nomes: as
          .slice(0, 3)
          .map((a) => a.nome)
          .join(', '),
        mais: as.length > 3 ? ` ${t('settings.ai.accounts.andMore', { n: as.length - 3 })}` : '',
      })

export function AiSection({ sub }: { sub?: string | undefined }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const canUsage = useAppState((e) => e.painel?.permissoes.includes('custos.ver'))
  const canAccounts = useAppState((e) => e.painel?.permissoes.includes('chaves.ia'))
  const [adding, setAdding] = useState<{ reentra?: AiAccount } | null>(null)
  const tab =
    sub === 'usage' || sub === 'voice' || sub === 'claude' || sub === 'agents' ? sub : ('accounts' as const)
  if (tab === 'claude')
    return (
      <>
        <SettingsTop titulo={t('settings.claude.title')} texto={t('settings.claude.intro')} />
        <ClaudeSection />
      </>
    )
  return (
    <>
      <SettingsTop titulo={t('settings.ai.title')} texto={t('settings.ai.intro')}>
        {canAccounts && (
          <Button
            tipo="principal"
            onClick={() => {
              if (tab !== 'accounts') go(`/w/${ws}/settings/ai`)
              setAdding({})
            }}
          >
            {t('settings.ai.accounts.add')}
          </Button>
        )}
      </SettingsTop>
      <SettingsTabs
        rotulo={t('settings.ai.title')}
        atual={tab}
        abas={[
          { chave: 'accounts', nome: t('settings.ai.tab.accounts'), rota: 'ai' },
          { chave: 'agents', nome: t('settings.ai.tab.agents'), rota: 'ai/agents' },
          { chave: 'voice', nome: t('settings.ai.tab.voice'), rota: 'ai/voice' },
          ...(canUsage ? [{ chave: 'usage', nome: t('settings.ai.tab.usage'), rota: 'ai/usage' }] : []),
        ]}
      />
      {tab === 'usage' ? (
        <>
          <PlanMeter />
          <Usage semTopo />
        </>
      ) : tab === 'voice' ? (
        <>
          <VoiceSection />
          <SpokenVoice />
          <VoiceDictionary />
        </>
      ) : (
        <AiAccounts aba={tab} adicionando={adding} setAdicionando={setAdding} />
      )}
    </>
  )
}

function AiAccounts({
  aba,
  adicionando,
  setAdicionando,
}: {
  aba: 'accounts' | 'agents'
  adicionando: { reentra?: AiAccount } | null
  setAdicionando: (v: { reentra?: AiAccount } | null) => void
}) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const agents = useAppState((e) => e.painel?.agentes) ?? []
  const canAccounts = useAppState((e) => e.painel?.permissoes.includes('chaves.ia'))
  const [accounts, setAccounts] = useState<AiAccount[] | null>(null)
  const [provider, setProvider] = useState<Providers | null>(null)
  const canUsage = useAppState((e) => e.painel?.permissoes.includes('custos.ver'))
  const [usage, setUsage] = useState<AiAccountUsage[] | 'loading' | 'failed'>('loading')
  const [failed, setFailed] = useState(false)
  const [renaming, setRenaming] = useState<{ id: string; nome: string } | null>(null)
  const [filter, setFilter] = useState<ListProvider | null>(null)
  const order = useRef<HTMLElement>(null)
  const movida = useRef<{ id: string; posicao: number; passo: -1 | 1 } | null>(null)
  const [added, setAdded] = useState<{ moved: MovedAgent[]; account: string } | null>(null)

  const load = useCallback(() => {
    setFailed(false)
    api
      .provedores(ws)
      .then(setProvider)
      .catch(() => {})
    if (!canAccounts) return setAccounts([])
    setUsage((u) => (u === 'failed' ? 'loading' : u))
    if (canUsage)
      api
        .usoContasIa(ws)
        .then(setUsage)
        .catch(() => setUsage('failed'))
    api
      .contasIa(ws)
      .then(setAccounts)
      .catch(() => setFailed(true))
  }, [ws, canAccounts, canUsage])
  useLoad(load, [load], { aviso: (a) => a.tipo === 'contas_ia' })

  const attempt = async (f: () => Promise<unknown>) => {
    try {
      await f()
      load()
    } catch (e) {
      noticesNotify((e as Error).message, { erro: true })
    }
  }
  const visible = (accounts ?? []).filter((c) => !c.removidaEm)
  const remove = (c: AiAccount) =>
    attempt(async () => {
      await api.removeContaIa(ws, c.id)
      noticesNotify(t('settings.ai.accounts.removed', { apelido: c.apelido }), {
        desfazer: () => attempt(() => api.restauraContaIa(ws, c.id)),
      })
    })
  const move = (c: AiAccount, step: -1 | 1) =>
    attempt(() => {
      const ids = (accounts ?? []).map((x) => x.id)
      const same = visible.filter((x) => x.provedor === c.provedor)
      const other = same[same.findIndex((x) => x.id === c.id) + step]
      if (!other) return Promise.resolve()
      movida.current = { id: c.id, posicao: same.indexOf(other), passo: step }
      const a = ids.indexOf(c.id)
      const b = ids.indexOf(other.id)
      ;[ids[a], ids[b]] = [ids[b] as string, ids[a] as string]
      return api.reordenaContasIa(ws, ids)
    })

  const ofVault = (provider?.segredos ?? []).filter(
    (s) => ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY'].includes(s.nome) && (s.guardado || s.noAmbiente),
  )
  const groups = (['claude-code', 'codex', 'anthropic', 'openai'] as Provider[])
    .map((p) => ({ p, contas: visible.filter((c) => c.provedor === p) }))
    .filter((g) => g.contas.length > 1)

  useFocus(() => {
    const m = movida.current
    if (!m) return
    const active = (accounts ?? []).filter((c) => !c.removidaEm)
    const account = active.find((c) => c.id === m.id)
    const group = active.filter((c) => c.provedor === account?.provedor)
    if (!account || group.indexOf(account) !== m.posicao) return
    movida.current = null
    const arrows = order.current?.querySelectorAll<HTMLButtonElement>(`[data-conta="${m.id}"] button`)
    return arrows?.[arrowForFocar(m.posicao, group.length, m.passo) === -1 ? 0 : 1]
  }, [accounts])

  if (aba === 'agents') {
    const state = loadState(accounts, failed)
    if (state === 'failed')
      return <Failure nivel="h3" titulo={t('settings.ai.accounts.loadFailed')} aoTentar={load} />
    if (state === 'loading')
      return <Skeleton rotulo={t('settings.ai.accounts.loading')} linhas={3} alturaMinima={140} />
    return <WhoThinks contas={visible} provedores={provider} />
  }

  const showAccount = (id: string) => {
    setFilter(null)
    const row = document.getElementById(`conta-${id}`)
    row?.scrollIntoView({ block: 'center' })
    row?.querySelector<HTMLButtonElement>('[aria-haspopup]')?.focus()
  }

  return (
    <>
      <MonthSummary />
      {canAccounts && (
        <DemoBanner
          ws={ws}
          added={added}
          accounts={accounts}
          showAccount={showAccount}
          signIn={(id) => setAdicionando({ reentra: visible.find((c) => c.id === id) as AiAccount })}
        />
      )}
      <section className="grupo-apps">
        <h3>{t('settings.ai.accounts.title')}</h3>
        <p className="discreto pequeno">{t('settings.ai.accounts.hint')}</p>
        {canUsage && usage === 'failed' && (
          <p className="discreto pequeno" role="alert">
            {t('settings.ai.accounts.usage.failed')}{' '}
            <button type="button" className="barra-uso-tentar" onClick={load}>
              {t('settings.ai.accounts.usage.retry')}
            </button>
          </p>
        )}
        {failed ? (
          <Failure nivel="h3" titulo={t('settings.ai.accounts.loadFailed')} aoTentar={load} />
        ) : !accounts ? (
          <Skeleton rotulo={t('settings.ai.accounts.loading')} linhas={3} alturaMinima={140} />
        ) : !visible.length && !ofVault.length && !provider?.claudeCode.instalado ? (
          <div className="vazio-contas">
            <p className="item-nome">{t('settings.ai.accounts.empty')}</p>
            <p className="discreto pequeno">{t('settings.ai.accounts.addHint')}</p>
            {canAccounts && (
              <Button tipo="principal" icone="mais" onClick={() => setAdicionando({})}>
                {t('settings.ai.accounts.add')}
              </Button>
            )}
          </div>
        ) : (
          <ul className="lista-apps">
            {visible
              .filter((c) => !filter || c.provedor === filter)
              .map((c) => {
                const used = Array.isArray(usage) ? usage.find((u) => u.contaId === c.id) : undefined
                const thinking = whoThink(c, visible, agents)
                const who = agents.filter((a) => thinking.includes(a) || used?.agentes.includes(a.id))
                return (
                  <li
                    key={c.id}
                    id={`conta-${c.id}`}
                    className={canUsage ? 'linha-conta com-uso' : 'linha-conta'}
                  >
                    <LogoAi
                      provedor={c.provedor === 'ollama' && c.runtime === 'lmstudio' ? 'lmstudio' : c.provedor}
                    />
                    <span className="item-textos">
                      {renaming?.id === c.id ? (
                        <form
                          className="linha"
                          onSubmit={(e) => {
                            e.preventDefault()
                            const fresh = renaming.nome.trim()
                            setRenaming(null)
                            if (fresh && fresh !== c.apelido)
                              attempt(() => api.mudaContaIa(ws, c.id, { apelido: fresh }))
                          }}
                        >
                          <input
                            aria-label={t('settings.ai.accounts.newName', { apelido: c.apelido })}
                            value={renaming.nome}
                            maxLength={80}
                            autoFocus
                            onChange={(e) => setRenaming({ id: c.id, nome: e.target.value })}
                            onKeyDown={(e) => e.key === 'Escape' && setRenaming(null)}
                          />
                          <Button tipo="principal" pequeno type="submit">
                            {t('settings.ai.accounts.save')}
                          </Button>
                        </form>
                      ) : (
                        <span className="item-nome">
                          {c.apelido} <AccountBadge conta={c} />
                        </span>
                      )}
                      <span className="item-sub">{accountDetail(c)}</span>
                      {c.motivo && (c.estado === 'invalid' || c.estado === 'limit') && (
                        <span
                          className={`item-sub ${c.estado === 'invalid' ? 'papel-texto-erro' : 'papel-texto-atencao'}`}
                        >
                          {c.motivo}
                        </span>
                      )}
                      <span className="item-sub">{names(t, who)}</span>
                      {canUsage && usage !== 'failed' && (
                        <AccountUsage
                          conta={c.apelido}
                          comChave={Boolean(c.ultimos4)}
                          uso={usage === 'loading' ? usage : used}
                        />
                      )}
                    </span>
                    <span className="pilha-brotos" aria-hidden="true">
                      {who.slice(0, 3).map((a) => (
                        <Broto key={a.id} cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={22} />
                      ))}
                    </span>
                    {enterByLogin(c) && c.estado === 'invalid' && canAccounts && (
                      <Button pequeno onClick={() => setAdicionando({ reentra: c })}>
                        {t('settings.ai.accounts.signinAgain')}
                      </Button>
                    )}
                    <Menu
                      rotulo={t('settings.ai.accounts.actionsOf', { apelido: c.apelido })}
                      itens={[
                        ...(enterByLogin(c)
                          ? [
                              {
                                rotulo: t('settings.ai.accounts.signinAgain'),
                                icone: 'chave',
                                faz: () => setAdicionando({ reentra: c }),
                              },
                            ]
                          : []),
                        {
                          rotulo: t('settings.ai.accounts.rename'),
                          icone: 'lapis',
                          faz: () => setRenaming({ id: c.id, nome: c.apelido }),
                        },
                        {
                          rotulo:
                            c.estado === 'disabled'
                              ? t('settings.ai.accounts.resume')
                              : t('settings.ai.accounts.pause'),
                          icone: c.estado === 'disabled' ? 'play' : 'pausa',
                          faz: () =>
                            attempt(() =>
                              api.mudaContaIa(ws, c.id, {
                                estado: c.estado === 'disabled' ? 'active' : 'disabled',
                              }),
                            ),
                        },
                        {
                          rotulo: t('settings.ai.accounts.remove'),
                          icone: 'lixo',
                          perigo: true,
                          separa: true,
                          faz: () => remove(c),
                        },
                      ]}
                    />
                  </li>
                )
              })}
            {provider?.claudeCode.instalado && !visible.some((c) => c.provedor === 'claude-code') && (
              <li className="linha-conta">
                <LogoAi provedor="claude-code" />
                <span className="item-textos">
                  <span className="item-nome">{t('settings.ai.accounts.serverClaude')}</span>
                  <span className="item-sub">{t('settings.ai.accounts.serverClaudeHint')}</span>
                </span>
              </li>
            )}
            {ofVault.map((s) => (
              <li key={s.nome} className="linha-conta">
                <LogoAi provedor={s.nome === 'OPENAI_API_KEY' ? 'openai' : 'anthropic'} />
                <span className="item-textos">
                  <span className="item-nome">
                    {s.nome === 'OPENAI_API_KEY'
                      ? s.guardado
                        ? t('settings.ai.accounts.openaiKeyVault')
                        : t('settings.ai.accounts.openaiKeyEnv')
                      : s.guardado
                        ? t('settings.ai.accounts.anthropicKeyVault')
                        : t('settings.ai.accounts.anthropicKeyEnv')}
                  </span>
                  <span className="item-sub">{t('settings.ai.accounts.keyHint')}</span>
                </span>
                {s.guardado && canAccounts && (
                  <IconButton
                    icone="lixo"
                    rotulo={t('settings.ai.accounts.deleteSecret', { nome: s.nome })}
                    onClick={() => attempt(() => api.apagaSegredo(ws, s.nome))}
                  />
                )}
              </li>
            ))}
            {canAccounts && (
              <li>
                <button type="button" className="linha-app" onClick={() => setAdicionando({})}>
                  <span className="icone-app icone-mais" aria-hidden="true">
                    <Icon nome="mais" tamanho={16} />
                  </span>
                  <span className="item-textos">
                    <span className="item-nome">{t('settings.ai.accounts.add')}</span>
                    <span className="item-sub">{t('settings.ai.accounts.addHint')}</span>
                  </span>
                  <Icon nome="direita" tamanho={16} />
                </button>
              </li>
            )}
          </ul>
        )}
      </section>
      {provider?.claudeCode.instalado && (
        <ClaudeCodeVersion ws={ws} pode={Boolean(canAccounts)} logo={<LogoAi provedor="claude-code" />} />
      )}
      {(provider as ProvidersWithCodex | null)?.codex?.instalado ? (
        <ClaudeCodeVersion
          ws={ws}
          pode={Boolean(canAccounts)}
          programa="codex"
          logo={<LogoAi provedor="codex" />}
        />
      ) : (
        provider && (
          <InstallCodex
            ws={ws}
            pode={Boolean(canAccounts)}
            logo={<LogoAi provedor="codex" />}
            pronto={load}
          />
        )
      )}

      {accounts && accounts.length + ofVault.length > 0 && (
        <Recolhivel titulo={t('settings.ai.providers.summary')}>
          <ProvidersSummary
            contas={visible}
            agentes={agents}
            claudeDetectado={Boolean(provider?.claudeCode.instalado)}
            chaves={ofVault.map((s) => (s.nome === 'OPENAI_API_KEY' ? 'openai' : 'anthropic'))}
            filtro={filter}
            muda={setFilter}
            logo={(p) => <LogoAi provedor={p} />}
          />
        </Recolhivel>
      )}

      {groups.length > 0 && (
        <section className="grupo-apps" ref={order}>
          <h3>{t('settings.ai.order.title')}</h3>
          <p className="discreto pequeno">{t('settings.ai.order.hint')}</p>
          {groups.map((g) => (
            <div key={g.p} className="ordem-grupo">
              <p className="campo-rotulo">{aiName(t, g.p)}</p>
              <ol className="ordem-contas">
                {g.contas.map((c, i) => (
                  <li key={c.id} data-conta={c.id}>
                    <span className="ordem-numero">{i + 1}</span>
                    <span className="item-textos">
                      <span className="item-nome">{c.apelido}</span>
                      {c.estado !== 'active' && (
                        <span className="item-sub">
                          {c.estado === 'disabled'
                            ? t('settings.ai.order.pausedSkipped')
                            : t('settings.ai.order.skippedNow')}
                        </span>
                      )}
                    </span>
                    <IconButton
                      icone="cima"
                      rotulo={t('settings.ai.order.before', { apelido: c.apelido })}
                      disabled={i === 0}
                      onClick={() => move(c, -1)}
                    />
                    <IconButton
                      icone="baixo"
                      rotulo={t('settings.ai.order.after', { apelido: c.apelido })}
                      disabled={i === g.contas.length - 1}
                      onClick={() => move(c, 1)}
                    />
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </section>
      )}

      {canAccounts && <LocalModels />}

      {adicionando && (
        <AddAccount
          ws={ws}
          {...(adicionando.reentra ? { reentra: adicionando.reentra } : {})}
          fecha={() => setAdicionando(null)}
          pronta={(c) => {
            noticesNotify(
              adicionando.reentra
                ? t('settings.ai.accounts.reconnected', { apelido: c.apelido })
                : t('settings.ai.accounts.added', { apelido: c.apelido }),
            )
            const { agentesMovidos } = c as AiAccount & { agentesMovidos?: MovedAgent[] }
            if (agentesMovidos?.length) setAdded({ moved: agentesMovidos, account: c.apelido })
            load()
          }}
        />
      )}
    </>
  )
}

function WhoThinks({ contas, provedores: p }: { contas: AiAccount[]; provedores: Providers | null }) {
  const { t } = useT()
  const panel = useAppState((e) => e.painel)
  const [error, setError] = useState('')
  if (!panel) return null
  const can = panel.cargo !== 'member'
  const modelsOf = (id: string) =>
    id === 'ollama'
      ? p?.ollama.modelos.length
        ? p.ollama.modelos
        : ['llama3.2']
      : (PROVIDERS.find((x) => x.id === id)?.modelos ?? [])
  const types = PROVIDERS.filter((x) => x.id !== 'demo')
  const withAccount = contas.filter((c) =>
    ['claude-code', 'codex', 'anthropic', 'openai'].includes(c.provedor),
  )
  const agentOptions: Option[] = [
    ...withAccount.map((c) => ({
      valor: `conta:${c.id}`,
      rotulo: c.apelido,
      sub: accountDetail(c),
      grupo: t('settings.ai.who.fixedAccount'),
    })),
    ...types.map((ti) => ({
      valor: `auto:${ti.id}`,
      rotulo: aiName(t, ti.id) ?? ti.nome,
      sub: contas.some((c) => c.provedor === ti.id) ? t('settings.ai.who.firstWithLimit') : ti.nome,
      grupo: t('settings.ai.who.byOrder'),
    })),
  ]
  const valueFrom = (a: Agent) => (a.contaIaId ? `conta:${a.contaIaId}` : `auto:${a.provedor}`)
  const choose = async (a: Agent, v: string) => {
    setError('')
    const [type, id] = v.split(':') as [string, string]
    const account = type === 'conta' ? contas.find((c) => c.id === id) : undefined
    const provider = (account?.provedor ?? id) as Provider
    const model = provider === a.provedor ? a.modelo : (modelsOf(provider)[0] ?? '')
    try {
      await api.mudaAgente(panel.workspace.id, a.id, {
        provedor: provider,
        modelo: model,
        contaIaId: account?.id ?? null,
      })
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const defaultValue = panel.workspace.ajustes.cerebroPadrao
  const changeDefault = async (provider: string, model: string) => {
    setError('')
    try {
      await api.ajusta(panel.workspace.id, {
        ajustes: { cerebroPadrao: provider ? { provedor: provider as Provider, modelo: model } : null },
      })
      await reload()
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const Model = ({
    provedor,
    valor,
    muda,
    rotulo,
  }: {
    provedor: string
    valor: string
    muda: (m: string) => void
    rotulo: string
  }) => {
    const ms = [...new Set([valor, ...modelsOf(provedor)].filter(Boolean))]
    if (ms.length < 2)
      return <span className="discreto pequeno">{modelName(provedor, valor || ms[0] || '')}</span>
    return (
      <Choice
        rotulo={rotulo}
        tamanho="p"
        desativado={!can}
        valor={valor}
        opcoes={ms.map((m) => ({ valor: m, rotulo: modelName(provedor, m), sub: m }))}
        muda={muda}
      />
    )
  }
  const EFFORTS: Option<Effort>[] = [
    { valor: 'low', rotulo: t('settings.ai.who.effortLow') },
    { valor: 'medium', rotulo: t('settings.ai.who.effortMedium') },
    { valor: 'high', rotulo: t('settings.ai.who.effortHigh') },
  ]
  return (
    <section className="grupo-apps">
      <h3>{t('settings.ai.who.title')}</h3>
      <p className="discreto pequeno">{t('settings.ai.who.hint')}</p>
      {error && (
        <p className="erro-texto pequeno" role="alert">
          {error}
        </p>
      )}
      <ul className="lista-apps quem-pensa">
        <li className="linha-conta">
          <span className="icone-app icone-mais" aria-hidden="true">
            <Icon nome="mais" tamanho={16} />
          </span>
          <span className="item-textos">
            <span className="item-nome">{t('settings.ai.who.newAgents')}</span>
            <span className="item-sub">{t('settings.ai.who.newAgentsHint')}</span>
          </span>
          <Choice
            rotulo={t('settings.ai.who.newAgentsAi')}
            tamanho="p"
            desativado={!can}
            valor={defaultValue?.provedor ?? ''}
            opcoes={[
              { valor: '', rotulo: t('settings.ai.who.bestAvailable') },
              ...types.map((ti) => ({ valor: ti.id, rotulo: aiName(t, ti.id) ?? ti.nome })),
            ]}
            muda={(v) => changeDefault(v, modelsOf(v)[0] ?? '')}
          />
          {defaultValue && (
            <Model
              provedor={defaultValue.provedor}
              valor={defaultValue.modelo}
              rotulo={t('settings.ai.who.newAgentsModel')}
              muda={(m) => changeDefault(defaultValue.provedor, m)}
            />
          )}
        </li>
        <li className="quem-pensa-colunas" aria-hidden="true">
          <span>{t('settings.ai.who.colAgent')}</span>
          <span>{t('settings.ai.who.colAccount')}</span>
          <span>{t('settings.ai.who.colModel')}</span>
          <span>{t('settings.ai.who.colEffort')}</span>
        </li>
        {panel.agentes.map((a) => (
          <li key={a.id} className="linha-conta">
            <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={30} />
            <span className="item-textos">
              <span className="item-nome">{a.nome}</span>
              {a.funcao && <span className="item-sub">{a.funcao}</span>}
            </span>
            <Choice
              rotulo={t('settings.ai.who.aiOf', { nome: a.nome })}
              tamanho="p"
              desativado={!can}
              valor={valueFrom(a)}
              opcoes={agentOptions}
              muda={(v) => choose(a, v)}
            />
            <Model
              provedor={a.provedor}
              valor={a.modelo}
              rotulo={t('settings.ai.who.modelOf', { nome: a.nome })}
              muda={(m) =>
                api.mudaAgente(panel.workspace.id, a.id, { modelo: m }).catch((e) => setError(e.message))
              }
            />
            <Choice<Effort>
              rotulo={t('settings.ai.who.effortOf', { nome: a.nome })}
              tamanho="p"
              variante="fantasma"
              desativado={!can}
              valor={a.esforco}
              opcoes={EFFORTS}
              muda={(v) =>
                api.mudaAgente(panel.workspace.id, a.id, { esforco: v }).catch((e) => setError(e.message))
              }
            />
          </li>
        ))}
      </ul>
    </section>
  )
}
