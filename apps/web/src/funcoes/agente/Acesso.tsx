import { type Access, type ActionCategory, type Agent as Ag, effectiveAccess } from '@broto/types'
import { type ReactNode, useState } from 'react'
import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { camadasDoAgente, decideCategoria, Efeito, heranca, Regras } from '../../primitivas/Autonomia'
import { Botao, Segmentado } from '../../primitivas/base'
import { Icone, type NomeIcone } from '../../primitivas/Icone'
import { IconeApp } from '../../primitivas/IconeApp'
import { AutonomiaAgente } from './AutonomiaAgente'
import { Salvar, useSalva } from './comum'

const CATEGORIA: Record<string, ActionCategory> = {
  comandos: 'comandos',
  web: 'internet',
  arquivos: 'arquivos',
  tarefas: 'tarefas',
  memoria: 'conhecimento',
  wiki: 'conhecimento',
  computador: 'computador',
  cofre: 'segredos',
  gestao: 'gestao',
  apps: 'apps',
}

const ICONE: Record<string, NomeIcone> = {
  arquivos: 'pasta',
  comandos: 'terminal',
  web: 'globo',
  computador: 'computador',
  tarefas: 'ok',
  memoria: 'broto',
  wiki: 'broto',
  cofre: 'cadeado',
  gestao: 'usuario',
}

interface Linha {
  id: string
  marca: ReactNode
  nome: string
  sobre: string
  categoria: ActionCategory
  valor: Access
  padrao: Access
  muda: Access
}

export function AcessoAba({ agente }: { agente: Ag }) {
  const { t, plural } = useT()
  const painel = useEstado((e) => e.painel)
  const { salva, estado } = useSalva(agente)
  const [abertas, setAbertas] = useState<string[]>([])
  if (!painel) return null
  const principalId = painel.workspace.ajustes.principalId ?? null
  const camadas = camadasDoAgente(agente, painel.workspace, painel.setores)
  const linhas: Linha[] = [
    ...painel.grupos.map((g) => ({
      id: g.id,
      marca: <Icone nome={ICONE[g.id] ?? 'pilha'} tamanho={18} />,
      nome: g.nome,
      sobre: g.descricao,
      categoria: CATEGORIA[g.id] ?? 'apps',
      valor: effectiveAccess(agente, g.id, principalId),
      padrao: effectiveAccess({ id: agente.id, acessos: {} }, g.id, principalId),
      muda: 'escrever' as Access,
    })),
    ...painel.conexoes.map((c) => ({
      id: `app:${c.id}`,
      marca: <IconeApp app={c.app} nome={c.nome} tamanho={18} />,
      nome: c.nome,
      sobre:
        c.estado === 'connected'
          ? t('agent.access.appConnected')
          : c.estado === 'disconnected'
            ? t('agent.access.appOff')
            : t('agent.access.appAttention'),
      categoria: 'apps' as ActionCategory,
      valor: (agente.acessos[`app:${c.id}`] ?? 'nenhum') as Access,
      padrao: 'nenhum' as Access,
      muda: 'escrever' as Access,
    })),
  ]
  const fora = linhas.filter((l) => l.valor !== l.padrao).length
  const nivel = (v: Access, app: boolean) =>
    v === 'nenhum'
      ? t('agent.access.level.none')
      : v === 'ler'
        ? t('agent.access.level.read')
        : app
          ? t('agent.access.level.change')
          : t('agent.access.level.write')
  const como = (l: Linha) => {
    if (l.valor === 'nenhum') return <span className="pf-fraco">{t('agent.access.never')}</span>
    const v = decideCategoria(l.categoria, camadas)
    if (v.decisao === 'permitir') return <span title={v.motivo}>{t('agent.access.alone')}</span>
    if (v.decisao === 'negar') return <span title={v.motivo}>{t('agent.access.never')}</span>
    return (
      <span className="pf-como" title={v.motivo}>
        <b>{t('agent.access.asks')}</b>
        <small>
          {l.categoria === 'comandos'
            ? t('agent.access.how.commands')
            : l.categoria === 'mensagens'
              ? t('agent.access.how.messages')
              : t('agent.access.how.change')}
        </small>
      </span>
    )
  }
  const sites = agente.sitesLiberados
  const regras = agente.autonomia.regras.length
  const secao = (id: string, titulo: string, resumo: string, corpo: ReactNode) => {
    const aberta = abertas.includes(id)
    return (
      <div className="pf-dobra">
        <button
          type="button"
          aria-expanded={aberta}
          onClick={() => setAbertas((a) => (aberta ? a.filter((x) => x !== id) : [...a, id]))}
        >
          <Icone nome={aberta ? 'baixo' : 'direita'} tamanho={14} />
          <strong>{titulo}</strong>
          <span>{resumo}</span>
        </button>
        {aberta && <div className="pf-dobra-corpo">{corpo}</div>}
      </div>
    )
  }
  return (
    <div className="pf-estreita larga">
      <AutonomiaAgente agente={agente} />
      <section className="pf-secao">
        <div className="pf-titulo">
          <h2>{t('agent.access.canUse', { name: agente.nome })}</h2>
          <span className="pf-fraco">{t('agent.access.offDefault', { n: fora, total: linhas.length })}</span>
          <Salvar {...estado} />
          <span className="tm-folga" />
          <button
            type="button"
            className="tm-link pf-pequeno"
            onClick={() => vai(`/w/${agente.workspaceId}/ajustes/apps`)}
          >
            {t('agent.access.connectApp')}
          </button>
        </div>
        <table className="pf-tabela">
          <thead>
            <tr>
              <th scope="col">{t('agent.access.col.what')}</th>
              <th scope="col">{t('agent.access.col.access')}</th>
              <th scope="col">{t('agent.access.col.how')}</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => {
              const app = l.id.startsWith('app:')
              const aberta = l.valor !== l.padrao || abertas.includes(l.id)
              return (
                <tr key={l.id}>
                  <th scope="row">
                    <span className="pf-oque">
                      {l.marca}
                      <span>{l.nome}</span>
                      <small className="tm-corta" title={l.sobre}>
                        {l.sobre}
                      </small>
                    </span>
                  </th>
                  <td>
                    {aberta ? (
                      <Segmentado<Access>
                        rotulo={t(app ? 'agent.access.appLabel' : 'agent.access.groupLabel', {
                          name: l.nome,
                        })}
                        valor={l.valor}
                        opcoes={(['nenhum', 'ler', 'escrever'] as const).map((v) => ({
                          valor: v,
                          texto: nivel(v, app),
                        }))}
                        muda={(v) => salva({ acessos: { ...agente.acessos, [l.id]: v } })}
                      />
                    ) : (
                      <span className="pf-nivel">
                        {nivel(l.valor, app)}
                        <button
                          type="button"
                          className="tm-link sublinhado pf-pequeno"
                          aria-label={t(app ? 'agent.access.appLabel' : 'agent.access.groupLabel', {
                            name: l.nome,
                          })}
                          onClick={() => setAbertas((a) => [...a, l.id])}
                        >
                          {t('agent.access.change')}
                        </button>
                      </span>
                    )}
                  </td>
                  <td>{como(l)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </section>
      <div className="pf-dobras">
        {secao(
          'sites',
          t('agent.access.sites.title'),
          sites === null
            ? t('agent.access.sites.anyShort')
            : plural('agent.access.sites.count', sites.length),
          <SitesLiberados agente={agente} />,
        )}
        {secao(
          'sempre',
          t('agent.access.always.title'),
          agente.sempreAprovado.length === 0
            ? t('agent.access.always.nothing')
            : agente.sempreAprovado.join(', '),
          agente.sempreAprovado.length === 0 ? (
            <p className="pf-fraco">{t('agent.access.always.empty')}</p>
          ) : (
            <ul className="pf-simples">
              {agente.sempreAprovado.map((f) => (
                <li key={f}>
                  <Icone nome="ok" tamanho={15} className="papel-texto-pronto" />
                  <code>{f}</code>
                  <span className="tm-folga" />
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
          ),
        )}
        {secao(
          'regras',
          t('agent.autonomy.rules', { name: agente.nome }),
          regras ? String(regras) : t('agent.access.always.nothing'),
          <>
            <Regras
              politica={agente.autonomia}
              herdadas={
                heranca(
                  painel.workspace.ajustes.autonomia,
                  painel.setores.find((s) => s.id === agente.setorId),
                ).regras
              }
              desativado={!painel.permissoes.includes('autonomia.gerenciar')}
              muda={(p) => salva({ autonomia: p })}
            />
            <p className="pf-fraco">{t('agent.autonomy.effect')}</p>
            <Efeito camadas={camadas} />
          </>,
        )}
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
    <>
      <Salvar {...estado} />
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
          <ul className="pf-simples">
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
    </>
  )
}
