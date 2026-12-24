import { type Agent, type AiAccount, type Effort, PROVIDERS, type Provider, screenLocale } from '@broto/types'
import { useCallback, useRef, useState } from 'react'
import { api, type Providers } from '../../../cliente/api'
import type { ProvidersWithCodex } from '../../../cliente/codex'
import { go } from '../../../cliente/route'
import { reload, useEstado } from '../../../cliente/store'
import { type Key, useT } from '../../../comum/i18n'
import { modelName } from '../../../comum/Model'
import { useFocus } from '../../../ganchos/dom'
import { useLoad } from '../../../ganchos/load'
import { Broto } from '../../../primitivas/Broto'
import { Button, IconButton, Label, when } from '../../../primitivas/base'
import { Choice, type Option } from '../../../primitivas/Choice'
import { Icon } from '../../../primitivas/Icon'
import { hasLogo, Logo } from '../../../primitivas/Logo'
import { Menu } from '../../../primitivas/Menu'
import { noticesNotify } from '../../../primitivas/Notices'
import { Recolhivel } from '../../../primitivas/Recolhivel'
import { Failure, Skeleton } from '../../../primitivas/States'
import { AdicionaConta } from '../AdicionaConta'
import { Uso } from '../Ajustes'
import { ClaudeSecao } from '../ClaudeSecao'
import { ModelosLocais } from '../ModelosLocais'
import { AbasAjustes, TopoAjustes } from '../TopoAjustes'
import { ResumoDoMes } from '../UsoSecao'
import type { ProvedorDaLista } from './contagemDosProvedores'
import { detalheDaConta, SeloConta } from './contas'
import { setaParaFocar } from './focoDaOrdem'
import { InstalaCodex } from './InstalaCodex'
import { MedidorDoPlano } from './MedidorDoPlano'
import { ResumoDosProvedores } from './ResumoDosProvedores'
import { usageByAccount } from './usageByAccount'
import { VersaoClaudeCode } from './VersaoClaudeCode'
import { VozFalada } from './VozFalada'
import { DicionarioDaVoz, VozSecao } from './VozSecao'

const IA: Record<string, { nome: string | Key; cor: string; letra: string }> = {
  'claude-code': { nome: 'Claude', cor: '#d97757', letra: 'C' },
  get codex() {
    return { ...(IA.openai as { cor: string }), nome: 'Codex', letra: 'X' }
  },
  anthropic: { nome: 'settings.ai.provider.anthropic', cor: '#d97757', letra: 'A' },
  openai: { nome: 'OpenAI', cor: '#10a37f', letra: 'O' },
  ollama: { nome: 'settings.ai.provider.local', cor: '#a3a3a3', letra: 'L' },
  demo: { nome: 'settings.ai.provider.demo', cor: '#9d80f0', letra: 'D' },
}

const nomeDaIa = (t: (c: Key) => string, id: string): string | undefined => {
  const n = IA[id]?.nome
  return n?.startsWith('settings.') ? t(n as Key) : n
}

function LogoIa({ provedor, tamanho = 34 }: { provedor: string; tamanho?: number }) {
  const ia = IA[provedor] ?? { cor: '#9d80f0', letra: '?' }
  return (
    <span
      className="icone-app"
      style={{ width: tamanho, height: tamanho, '--cor-app': ia.cor } as never}
      aria-hidden="true"
    >
      {hasLogo(provedor) ? <Logo id={provedor} tamanho={Math.round(tamanho * 0.55)} /> : ia.letra}
    </span>
  )
}

const entraPorLogin = (c: AiAccount) =>
  c.provedor === 'claude-code' || (c.provedor === 'codex' && !c.ultimos4)

function quemPensa(conta: AiAccount, contas: AiAccount[], agentes: Agent[]): Agent[] {
  const primeira = contas.find(
    (x) => x.provedor === conta.provedor && !x.removidaEm && (x.estado === 'active' || x.estado === 'limit'),
  )
  return agentes.filter(
    (a) =>
      a.contaIaId === conta.id ||
      (!a.contaIaId &&
        a.provedor === conta.provedor &&
        primeira?.id === conta.id &&
        conta.provedor !== 'ollama'),
  )
}

const nomes = (t: ReturnType<typeof useT>['t'], as: Agent[]) =>
  as.length === 0
    ? t('settings.ai.accounts.nobody')
    : t(as.length === 1 ? 'settings.ai.accounts.thinks.one' : 'settings.ai.accounts.thinks.other', {
        nomes: as
          .slice(0, 3)
          .map((a) => a.nome)
          .join(', '),
        mais: as.length > 3 ? ` ${t('settings.ai.accounts.andMore', { n: as.length - 3 })}` : '',
      })

function accountUsage(t: ReturnType<typeof useT>['t'], u: { execucoes: number; tokens: number } | undefined) {
  if (!u) return t('settings.ai.accounts.noUsage')
  return t(u.execucoes === 1 ? 'settings.ai.accounts.usage.one' : 'settings.ai.accounts.usage.other', {
    n: u.execucoes.toLocaleString(screenLocale()),
    tokens: u.tokens.toLocaleString(screenLocale()),
  })
}

export function IaSecao({ sub }: { sub?: string | undefined }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const podeUso = useEstado((e) => e.painel?.permissoes.includes('custos.ver'))
  const podeContas = useEstado((e) => e.painel?.permissoes.includes('chaves.ia'))
  const [adicionando, setAdicionando] = useState<{ reentra?: AiAccount } | null>(null)
  const aba =
    sub === 'uso' || sub === 'voz' || sub === 'claude' || sub === 'agentes' ? sub : ('contas' as const)
  if (aba === 'claude')
    return (
      <>
        <TopoAjustes titulo={t('settings.claude.title')} texto={t('settings.claude.intro')} />
        <ClaudeSecao />
      </>
    )
  return (
    <>
      <TopoAjustes titulo={t('settings.ai.title')} texto={t('settings.ai.intro')}>
        {podeContas && (
          <Button
            tipo="principal"
            onClick={() => {
              if (aba !== 'contas') go(`/w/${ws}/ajustes/ia`)
              setAdicionando({})
            }}
          >
            {t('settings.ai.accounts.add')}
          </Button>
        )}
      </TopoAjustes>
      <AbasAjustes
        rotulo={t('settings.ai.title')}
        atual={aba}
        abas={[
          { chave: 'contas', nome: t('settings.ai.tab.accounts'), rota: 'ia' },
          { chave: 'agentes', nome: t('settings.ai.tab.agents'), rota: 'ia/agentes' },
          { chave: 'voz', nome: t('settings.ai.tab.voice'), rota: 'ia/voz' },
          ...(podeUso ? [{ chave: 'uso', nome: t('settings.ai.tab.usage'), rota: 'ia/uso' }] : []),
        ]}
      />
      {aba === 'uso' ? (
        <>
          <MedidorDoPlano />
          <Uso semTopo />
        </>
      ) : aba === 'voz' ? (
        <>
          <VozSecao />
          <VozFalada />
          <DicionarioDaVoz />
        </>
      ) : (
        <ContasDeIa aba={aba} adicionando={adicionando} setAdicionando={setAdicionando} />
      )}
    </>
  )
}

function ContasDeIa({
  aba,
  adicionando,
  setAdicionando,
}: {
  aba: 'contas' | 'agentes'
  adicionando: { reentra?: AiAccount } | null
  setAdicionando: (v: { reentra?: AiAccount } | null) => void
}) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const podeContas = useEstado((e) => e.painel?.permissoes.includes('chaves.ia'))
  const [contas, setContas] = useState<AiAccount[] | null>(null)
  const [prov, setProv] = useState<Providers | null>(null)
  const podeUso = useEstado((e) => e.painel?.permissoes.includes('custos.ver'))
  const [uso, setUso] = useState<ReturnType<typeof usageByAccount> | null>(null)
  const [falhou, setFalhou] = useState(false)
  const [renomeando, setRenomeando] = useState<{ id: string; nome: string } | null>(null)
  const [filtro, setFiltro] = useState<ProvedorDaLista | null>(null)
  const ordem = useRef<HTMLElement>(null)
  const movida = useRef<{ id: string; posicao: number; passo: -1 | 1 } | null>(null)

  const carrega = useCallback(() => {
    setFalhou(false)
    api
      .provedores(ws)
      .then(setProv)
      .catch(() => {})
    if (!podeContas) return setContas([])
    if (podeUso)
      api
        .usoAgregado(ws)
        .then((u) => setUso(usageByAccount(u.linhas)))
        .catch(() => setUso(null))
    api
      .contasIa(ws)
      .then(setContas)
      .catch(() => setFalhou(true))
  }, [ws, podeContas, podeUso])
  useLoad(carrega, [carrega], { aviso: (a) => a.tipo === 'contas_ia' })

  const tenta = async (f: () => Promise<unknown>) => {
    try {
      await f()
      carrega()
    } catch (e) {
      noticesNotify((e as Error).message, { erro: true })
    }
  }
  const visiveis = (contas ?? []).filter((c) => !c.removidaEm)
  const remove = (c: AiAccount) =>
    tenta(async () => {
      await api.removeContaIa(ws, c.id)
      noticesNotify(t('settings.ai.accounts.removed', { apelido: c.apelido }), {
        desfazer: () => tenta(() => api.restauraContaIa(ws, c.id)),
      })
    })
  const move = (c: AiAccount, passo: -1 | 1) =>
    tenta(() => {
      const ids = (contas ?? []).map((x) => x.id)
      const mesmas = visiveis.filter((x) => x.provedor === c.provedor)
      const outra = mesmas[mesmas.findIndex((x) => x.id === c.id) + passo]
      if (!outra) return Promise.resolve()
      movida.current = { id: c.id, posicao: mesmas.indexOf(outra), passo }
      const a = ids.indexOf(c.id)
      const b = ids.indexOf(outra.id)
      ;[ids[a], ids[b]] = [ids[b] as string, ids[a] as string]
      return api.reordenaContasIa(ws, ids)
    })

  const doCofre = (prov?.segredos ?? []).filter(
    (s) => ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY'].includes(s.nome) && (s.guardado || s.noAmbiente),
  )
  const grupos = (['claude-code', 'codex', 'anthropic', 'openai'] as Provider[])
    .map((p) => ({ p, contas: visiveis.filter((c) => c.provedor === p) }))
    .filter((g) => g.contas.length > 1)

  useFocus(() => {
    const m = movida.current
    if (!m) return
    const ativas = (contas ?? []).filter((c) => !c.removidaEm)
    const conta = ativas.find((c) => c.id === m.id)
    const grupo = ativas.filter((c) => c.provedor === conta?.provedor)
    if (!conta || grupo.indexOf(conta) !== m.posicao) return
    movida.current = null
    const setas = ordem.current?.querySelectorAll<HTMLButtonElement>(`[data-conta="${m.id}"] button`)
    return setas?.[setaParaFocar(m.posicao, grupo.length, m.passo) === -1 ? 0 : 1]
  }, [contas])

  if (aba === 'agentes') return <QuemPensa contas={visiveis} provedores={prov} />

  return (
    <>
      <ResumoDoMes />
      <section className="grupo-apps">
        <h3>{t('settings.ai.accounts.title')}</h3>
        <p className="discreto pequeno">{t('settings.ai.accounts.hint')}</p>
        {falhou ? (
          <Failure nivel="h3" titulo={t('settings.ai.accounts.loadFailed')} aoTentar={carrega} />
        ) : !contas ? (
          <Skeleton rotulo={t('settings.ai.accounts.loading')} linhas={3} alturaMinima={140} />
        ) : !visiveis.length && !doCofre.length && !prov?.claudeCode.instalado ? (
          <div className="vazio-contas">
            <p className="item-nome">{t('settings.ai.accounts.empty')}</p>
            <p className="discreto pequeno">{t('settings.ai.accounts.addHint')}</p>
            {podeContas && (
              <Button tipo="principal" icone="mais" onClick={() => setAdicionando({})}>
                {t('settings.ai.accounts.add')}
              </Button>
            )}
          </div>
        ) : (
          <ul className="lista-apps">
            {visiveis
              .filter((c) => !filtro || c.provedor === filtro)
              .map((c) => {
                const quem = quemPensa(c, visiveis, agentes)
                return (
                  <li key={c.id} className="linha-conta">
                    <LogoIa
                      provedor={c.provedor === 'ollama' && c.runtime === 'lmstudio' ? 'lmstudio' : c.provedor}
                    />
                    <span className="item-textos">
                      {renomeando?.id === c.id ? (
                        <form
                          className="linha"
                          onSubmit={(e) => {
                            e.preventDefault()
                            const novo = renomeando.nome.trim()
                            setRenomeando(null)
                            if (novo && novo !== c.apelido)
                              tenta(() => api.mudaContaIa(ws, c.id, { apelido: novo }))
                          }}
                        >
                          <input
                            aria-label={t('settings.ai.accounts.newName', { apelido: c.apelido })}
                            value={renomeando.nome}
                            maxLength={80}
                            autoFocus
                            onChange={(e) => setRenomeando({ id: c.id, nome: e.target.value })}
                            onKeyDown={(e) => e.key === 'Escape' && setRenomeando(null)}
                          />
                          <Button tipo="principal" pequeno type="submit">
                            {t('settings.ai.accounts.save')}
                          </Button>
                        </form>
                      ) : (
                        <span className="item-nome">
                          {c.apelido} <SeloConta conta={c} />
                        </span>
                      )}
                      <span className="item-sub">{detalheDaConta(c)}</span>
                      {c.motivo && (c.estado === 'invalid' || c.estado === 'limit') ? (
                        <span
                          className={`item-sub ${c.estado === 'invalid' ? 'papel-texto-erro' : 'papel-texto-atencao'}`}
                        >
                          {c.motivo}
                        </span>
                      ) : (
                        <span className="item-sub">{nomes(t, quem)}</span>
                      )}
                      {uso && <span className="item-sub uso-da-conta">{accountUsage(t, uso.get(c.id))}</span>}
                    </span>
                    <span className="pilha-brotos" aria-hidden="true">
                      {quem.slice(0, 3).map((a) => (
                        <Broto key={a.id} cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={22} />
                      ))}
                    </span>
                    {entraPorLogin(c) && c.estado === 'invalid' && podeContas && (
                      <Button pequeno onClick={() => setAdicionando({ reentra: c })}>
                        {t('settings.ai.accounts.signinAgain')}
                      </Button>
                    )}
                    <Menu
                      rotulo={t('settings.ai.accounts.actionsOf', { apelido: c.apelido })}
                      itens={[
                        ...(entraPorLogin(c)
                          ? [
                              {
                                rotulo: t('settings.ai.accounts.signinAgain'),
                                icone: 'chave' as const,
                                faz: () => setAdicionando({ reentra: c }),
                              },
                            ]
                          : []),
                        {
                          rotulo: t('settings.ai.accounts.rename'),
                          icone: 'lapis',
                          faz: () => setRenomeando({ id: c.id, nome: c.apelido }),
                        },
                        {
                          rotulo:
                            c.estado === 'disabled'
                              ? t('settings.ai.accounts.resume')
                              : t('settings.ai.accounts.pause'),
                          icone: c.estado === 'disabled' ? 'play' : 'pausa',
                          faz: () =>
                            tenta(() =>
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
            {prov?.claudeCode.instalado && !visiveis.some((c) => c.provedor === 'claude-code') && (
              <li className="linha-conta">
                <LogoIa provedor="claude-code" />
                <span className="item-textos">
                  <span className="item-nome">{t('settings.ai.accounts.serverClaude')}</span>
                  <span className="item-sub">{t('settings.ai.accounts.serverClaudeHint')}</span>
                </span>
              </li>
            )}
            {doCofre.map((s) => (
              <li key={s.nome} className="linha-conta">
                <LogoIa provedor={s.nome === 'OPENAI_API_KEY' ? 'openai' : 'anthropic'} />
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
                {s.guardado && podeContas && (
                  <IconButton
                    icone="lixo"
                    rotulo={t('settings.ai.accounts.deleteSecret', { nome: s.nome })}
                    onClick={() => tenta(() => api.apagaSegredo(ws, s.nome))}
                  />
                )}
              </li>
            ))}
            {podeContas && (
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
      {prov?.claudeCode.instalado && (
        <VersaoClaudeCode ws={ws} pode={Boolean(podeContas)} logo={<LogoIa provedor="claude-code" />} />
      )}
      {(prov as ProvidersWithCodex | null)?.codex?.instalado ? (
        <VersaoClaudeCode
          ws={ws}
          pode={Boolean(podeContas)}
          programa="codex"
          logo={<LogoIa provedor="codex" />}
        />
      ) : (
        prov && (
          <InstalaCodex
            ws={ws}
            pode={Boolean(podeContas)}
            logo={<LogoIa provedor="codex" />}
            pronto={carrega}
          />
        )
      )}

      {contas && contas.length + doCofre.length > 0 && (
        <Recolhivel titulo={t('settings.ai.providers.summary')}>
          <ResumoDosProvedores
            contas={visiveis}
            agentes={agentes}
            claudeDetectado={Boolean(prov?.claudeCode.instalado)}
            chaves={doCofre.map((s) => (s.nome === 'OPENAI_API_KEY' ? 'openai' : 'anthropic'))}
            filtro={filtro}
            muda={setFiltro}
            logo={(p) => <LogoIa provedor={p} />}
          />
        </Recolhivel>
      )}

      {grupos.length > 0 && (
        <section className="grupo-apps" ref={ordem}>
          <h3>{t('settings.ai.order.title')}</h3>
          <p className="discreto pequeno">{t('settings.ai.order.hint')}</p>
          {grupos.map((g) => (
            <div key={g.p} className="ordem-grupo">
              <p className="campo-rotulo">{nomeDaIa(t, g.p)}</p>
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

      <ModelosLocais />

      {adicionando && (
        <AdicionaConta
          ws={ws}
          {...(adicionando.reentra ? { reentra: adicionando.reentra } : {})}
          fecha={() => setAdicionando(null)}
          pronta={(c) => {
            noticesNotify(
              adicionando.reentra
                ? t('settings.ai.accounts.reconnected', { apelido: c.apelido })
                : t('settings.ai.accounts.added', { apelido: c.apelido }),
            )
            carrega()
          }}
        />
      )}
    </>
  )
}

function QuemPensa({ contas, provedores: p }: { contas: AiAccount[]; provedores: Providers | null }) {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const [erro, setErro] = useState('')
  if (!painel) return null
  const pode = painel.cargo !== 'member'
  const modelosDe = (id: string) =>
    id === 'ollama'
      ? p?.ollama.modelos.length
        ? p.ollama.modelos
        : ['llama3.2']
      : (PROVIDERS.find((x) => x.id === id)?.modelos ?? [])
  const tipos = PROVIDERS.filter((x) => x.id !== 'demo')
  const comConta = contas.filter((c) => ['claude-code', 'codex', 'anthropic', 'openai'].includes(c.provedor))
  const opcoesAgente: Option[] = [
    ...comConta.map((c) => ({
      valor: `conta:${c.id}`,
      rotulo: c.apelido,
      sub: detalheDaConta(c),
      grupo: t('settings.ai.who.fixedAccount'),
    })),
    ...tipos.map((ti) => ({
      valor: `auto:${ti.id}`,
      rotulo: nomeDaIa(t, ti.id) ?? ti.nome,
      sub: contas.some((c) => c.provedor === ti.id) ? t('settings.ai.who.firstWithLimit') : ti.nome,
      grupo: t('settings.ai.who.byOrder'),
    })),
  ]
  const valorDe = (a: Agent) => (a.contaIaId ? `conta:${a.contaIaId}` : `auto:${a.provedor}`)
  const escolhe = async (a: Agent, v: string) => {
    setErro('')
    const [tipo, id] = v.split(':') as [string, string]
    const conta = tipo === 'conta' ? contas.find((c) => c.id === id) : undefined
    const provedor = (conta?.provedor ?? id) as Provider
    const modelo = provedor === a.provedor ? a.modelo : (modelosDe(provedor)[0] ?? '')
    try {
      await api.mudaAgente(painel.workspace.id, a.id, { provedor, modelo, contaIaId: conta?.id ?? null })
    } catch (e) {
      setErro((e as Error).message)
    }
  }
  const padrao = painel.workspace.ajustes.cerebroPadrao
  const mudaPadrao = async (provedor: string, modelo: string) => {
    setErro('')
    try {
      await api.ajusta(painel.workspace.id, {
        ajustes: { cerebroPadrao: provedor ? { provedor: provedor as Provider, modelo } : null },
      })
      await reload()
    } catch (e) {
      setErro((e as Error).message)
    }
  }
  const Modelo = ({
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
    const ms = [...new Set([valor, ...modelosDe(provedor)].filter(Boolean))]
    if (ms.length < 2)
      return <span className="discreto pequeno">{modelName(provedor, valor || ms[0] || '')}</span>
    return (
      <Choice
        rotulo={rotulo}
        tamanho="p"
        desativado={!pode}
        valor={valor}
        opcoes={ms.map((m) => ({ valor: m, rotulo: modelName(provedor, m), sub: m }))}
        muda={muda}
      />
    )
  }
  const ESFORCOS: Option<Effort>[] = [
    { valor: 'low', rotulo: t('settings.ai.who.effortLow') },
    { valor: 'medium', rotulo: t('settings.ai.who.effortMedium') },
    { valor: 'high', rotulo: t('settings.ai.who.effortHigh') },
  ]
  return (
    <section className="grupo-apps">
      <h3>{t('settings.ai.who.title')}</h3>
      <p className="discreto pequeno">{t('settings.ai.who.hint')}</p>
      {erro && (
        <p className="erro-texto pequeno" role="alert">
          {erro}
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
            desativado={!pode}
            valor={padrao?.provedor ?? ''}
            opcoes={[
              { valor: '', rotulo: t('settings.ai.who.bestAvailable') },
              ...tipos.map((ti) => ({ valor: ti.id, rotulo: nomeDaIa(t, ti.id) ?? ti.nome })),
            ]}
            muda={(v) => mudaPadrao(v, modelosDe(v)[0] ?? '')}
          />
          {padrao && (
            <Modelo
              provedor={padrao.provedor}
              valor={padrao.modelo}
              rotulo={t('settings.ai.who.newAgentsModel')}
              muda={(m) => mudaPadrao(padrao.provedor, m)}
            />
          )}
        </li>
        <li className="quem-pensa-colunas" aria-hidden="true">
          <span>{t('settings.ai.who.colAgent')}</span>
          <span>{t('settings.ai.who.colAccount')}</span>
          <span>{t('settings.ai.who.colModel')}</span>
          <span>{t('settings.ai.who.colEffort')}</span>
        </li>
        {painel.agentes.map((a) => (
          <li key={a.id} className="linha-conta">
            <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={30} />
            <span className="item-textos">
              <span className="item-nome">{a.nome}</span>
              {a.funcao && <span className="item-sub">{a.funcao}</span>}
            </span>
            <Choice
              rotulo={t('settings.ai.who.aiOf', { nome: a.nome })}
              tamanho="p"
              desativado={!pode}
              valor={valorDe(a)}
              opcoes={opcoesAgente}
              muda={(v) => escolhe(a, v)}
            />
            <Modelo
              provedor={a.provedor}
              valor={a.modelo}
              rotulo={t('settings.ai.who.modelOf', { nome: a.nome })}
              muda={(m) =>
                api.mudaAgente(painel.workspace.id, a.id, { modelo: m }).catch((e) => setErro(e.message))
              }
            />
            <Choice<Effort>
              rotulo={t('settings.ai.who.effortOf', { nome: a.nome })}
              tamanho="p"
              variante="fantasma"
              desativado={!pode}
              valor={a.esforco}
              opcoes={ESFORCOS}
              muda={(v) =>
                api.mudaAgente(painel.workspace.id, a.id, { esforco: v }).catch((e) => setErro(e.message))
              }
            />
          </li>
        ))}
      </ul>
    </section>
  )
}
