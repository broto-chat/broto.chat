import { type Access, type Agent as Ag, effectiveAccess } from '@broto/types'
import { useState } from 'react'
import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { Botao, Segmentado } from '../../primitivas/base'
import { Icone } from '../../primitivas/Icone'
import { IconeApp } from '../../primitivas/IconeApp'
import { AutonomiaAgente } from './AutonomiaAgente'
import { Salvar, useSalva } from './comum'

export function AcessoAba({ agente }: { agente: Ag }) {
  const { t } = useT()
  const grupos = useEstado((e) => e.painel?.grupos)
  const principalId = useEstado((e) => e.painel?.workspace.ajustes.principalId ?? null)
  const conexoes = useEstado((e) => e.painel?.conexoes) ?? []
  const { salva, estado } = useSalva(agente)
  return (
    <div className="perfil-grade">
      <section className="cartao coluna-larga">
        <div className="cartao-topo">
          <h2>{t('agent.access.tools')}</h2>
          <Salvar {...estado} />
        </div>
        <ul className="lista-acessos">
          {grupos?.map((g) => (
            <li key={g.id}>
              <span className="item-textos">
                <span className="item-nome">{g.nome}</span>
                <span className="item-sub">{g.descricao}</span>
                {g.id === 'comandos' &&
                  agente.acessos.comandos === 'escrever' &&
                  !agente.sempreAprovado.includes('rodar_comando') && (
                    <span className="papel-texto-risco item-sub">
                      <Icone nome="cadeado" tamanho={12} className="inline" /> {t('agent.access.eachCommand')}
                    </span>
                  )}
              </span>
              <Segmentado<Access>
                rotulo={t('agent.access.groupLabel', { name: g.nome })}
                valor={effectiveAccess(agente, g.id, principalId)}
                opcoes={[
                  { valor: 'nenhum', texto: t('agent.access.level.none') },
                  { valor: 'ler', texto: t('agent.access.level.read') },
                  { valor: 'escrever', texto: t('agent.access.level.write') },
                ]}
                muda={(v) => salva({ acessos: { ...agente.acessos, [g.id]: v } })}
              />
            </li>
          ))}
        </ul>
        <div className="cartao-topo">
          <h2>{t('agent.access.apps')}</h2>
          <button
            type="button"
            className="link-botao pequeno"
            onClick={() => vai(`/w/${agente.workspaceId}/ajustes/apps`)}
          >
            {t('agent.access.connectApp')}
          </button>
        </div>
        {conexoes.length === 0 ? (
          <p className="discreto">{t('agent.access.noApps')}</p>
        ) : (
          <ul className="lista-acessos">
            {conexoes.map((c) => (
              <li key={c.id}>
                <IconeApp app={c.app} nome={c.nome} tamanho={30} />
                <span className="item-textos">
                  <span className="item-nome">{c.nome}</span>
                  <span className="item-sub">
                    {t('agent.access.appSummary', {
                      reads: c.ferramentas.filter((f) => f.soLeitura).length,
                      writes: c.ferramentas.filter((f) => !f.soLeitura).length,
                    })}
                    {c.estado !== 'connected'
                      ? ` · ${c.estado === 'disconnected' ? t('agent.access.appOff') : t('agent.access.appAttention')}`
                      : ''}
                  </span>
                </span>
                <Segmentado<Access>
                  rotulo={t('agent.access.appLabel', { name: c.nome })}
                  valor={agente.acessos[`app:${c.id}`] ?? 'nenhum'}
                  opcoes={[
                    { valor: 'nenhum', texto: t('agent.access.level.none') },
                    { valor: 'ler', texto: t('agent.access.level.read') },
                    { valor: 'escrever', texto: t('agent.access.level.change') },
                  ]}
                  muda={(v) => salva({ acessos: { ...agente.acessos, [`app:${c.id}`]: v } })}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
      <AutonomiaAgente agente={agente} />
      <div className="coluna">
        <SitesLiberados agente={agente} />
        <section className="cartao">
          <h2>{t('agent.access.always.title')}</h2>
          {agente.sempreAprovado.length === 0 ? (
            <p className="discreto">{t('agent.access.always.empty')}</p>
          ) : (
            <ul className="lista-simples">
              {agente.sempreAprovado.map((f) => (
                <li key={f}>
                  <Icone nome="ok" tamanho={15} className="papel-texto-pronto" />
                  <code>{f}</code>
                  <span className="espaco" />
                  <button
                    type="button"
                    className="botao-icone"
                    aria-label={t('agent.access.always.revoke', { name: f })}
                    onClick={() => salva({ sempreAprovado: agente.sempreAprovado.filter((x) => x !== f) })}
                  >
                    <Icone nome="x" tamanho={15} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}

function SitesLiberados({ agente }: { agente: Ag }) {
  const { t } = useT()
  const { salva, estado } = useSalva(agente)
  const [novo, setNovo] = useState('')
  const sites = agente.sitesLiberados
  const adiciona = () => {
    const d = novo
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '')
    if (!d) return
    salva({ sitesLiberados: [...new Set([...(sites ?? []), d])] })
    setNovo('')
  }
  return (
    <section className="cartao">
      <div className="cartao-topo">
        <h2>{t('agent.access.sites.title')}</h2>
        <Salvar {...estado} />
      </div>
      <Segmentado
        rotulo={t('agent.access.sites.label')}
        valor={sites === null ? 'todos' : 'lista'}
        opcoes={[
          { valor: 'todos', texto: t('agent.access.sites.any') },
          { valor: 'lista', texto: t('agent.access.sites.only') },
        ]}
        muda={(v) => salva({ sitesLiberados: v === 'todos' ? null : (sites ?? []) })}
      />
      {sites !== null && (
        <>
          <ul className="lista-simples">
            {sites.map((d) => (
              <li key={d}>
                <Icone nome="globo" tamanho={15} />
                <span className="item-nome">{d}</span>
                <span className="espaco" />
                <button
                  type="button"
                  className="botao-icone"
                  aria-label={t('agent.access.sites.remove', { domain: d })}
                  onClick={() => salva({ sitesLiberados: sites.filter((x) => x !== d) })}
                >
                  <Icone nome="x" tamanho={15} />
                </button>
              </li>
            ))}
            {sites.length === 0 && <li className="discreto">{t('agent.access.sites.none')}</li>}
          </ul>
          <form
            className="linha"
            onSubmit={(e) => {
              e.preventDefault()
              adiciona()
            }}
          >
            <input
              value={novo}
              onChange={(e) => setNovo(e.target.value)}
              placeholder={t('agent.access.sites.placeholder')}
              aria-label={t('agent.access.sites.domainLabel')}
            />
            <Botao pequeno type="submit" disabled={!novo.trim()}>
              {t('agent.access.sites.allow')}
            </Botao>
          </form>
          <p className="discreto pequeno">{t('agent.access.sites.hint')}</p>
        </>
      )}
    </section>
  )
}
