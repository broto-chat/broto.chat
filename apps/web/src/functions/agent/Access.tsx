import { type Access, type ActionCategory, type Agent as Ag, effectiveAccess } from '@broto/types'
import { type ReactNode, useState } from 'react'
import { go } from '../../client/route'
import { useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { hasMachine } from '../../common/machines'
import { AppIcon } from '../../primitives/AppIcon'
import { agentLayers, decideCategory, Effect, inheritance, Rules } from '../../primitives/Autonomy'
import { Button, Segmented } from '../../primitives/base'
import { Icon } from '../../primitives/Icon'
import { AgentAutonomy } from './AgentAutonomy'
import { Save, useSave } from './common'

const CATEGORY: Record<string, ActionCategory> = {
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

const ICON: Record<string, string> = {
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

interface Line {
  id: string
  marca: ReactNode
  nome: string
  sobre: string
  categoria: ActionCategory
  valor: Access
  padrao: Access
  muda: Access
}

export function AccessTab({ agente, readOnly }: { agente: Ag; readOnly: boolean }) {
  const { t, plural } = useT()
  const panel = useAppState((e) => e.painel)
  const { salva, estado } = useSave(agente)
  const [openItems, setOpenItems] = useState<string[]>([])
  const [reason, setReason] = useState<string | null>(null)
  if (!panel) return null
  const mainId = panel.workspace.ajustes.principalId ?? null
  const layers = agentLayers(agente, panel.workspace, panel.setores)
  const lines: Line[] = [
    ...panel.grupos.map((g) => ({
      id: g.id,
      marca: <Icon nome={ICON[g.id] ?? 'pilha'} tamanho={18} />,
      nome: g.nome,
      sobre: g.descricao,
      categoria: CATEGORY[g.id] ?? 'apps',
      valor: effectiveAccess(agente, g.id, mainId),
      padrao: effectiveAccess({ id: agente.id, acessos: {} }, g.id, mainId),
      muda: 'escrever' as Access,
    })),
    ...panel.conexoes.map((c) => ({
      id: `app:${c.id}`,
      marca: <AppIcon app={c.app} nome={c.nome} tamanho={18} />,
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
  const outside = lines.filter((l) => l.valor !== l.padrao).length
  const level = (v: Access, app: boolean) =>
    v === 'nenhum'
      ? t('agent.access.level.none')
      : v === 'ler'
        ? t('agent.access.level.read')
        : app
          ? t('agent.access.level.change')
          : t('agent.access.level.write')
  const withoutMachine = !hasMachine(agente, panel.workspace, panel.maquinas)
  const how = (l: Line) => {
    if (l.id === 'computador' && withoutMachine)
      return (
        <span className="pf-como">
          <b>{t('agent.access.noMachine')}</b>
          {panel.permissoes.includes('maquinas.gerenciar') && (
            <button
              type="button"
              className="tm-link sublinhado pf-pequeno"
              onClick={() => go(`/w/${agente.workspaceId}/ajustes/maquinas`)}
            >
              {t('agent.access.addMachine')}
            </button>
          )}
        </span>
      )
    if (l.valor === 'nenhum') return <span className="pf-fraco">{t('agent.access.never')}</span>
    const v = decideCategory(l.categoria, layers)
    const asks = v.decisao !== 'permitir' && v.decisao !== 'negar'
    return (
      <span className="pf-como">
        <button
          type="button"
          className="pf-motivo"
          aria-expanded={reason === l.id}
          onClick={() => setReason(reason === l.id ? null : l.id)}
        >
          {asks ? (
            <b>{t('agent.access.asks')}</b>
          ) : v.decisao === 'permitir' ? (
            t('agent.access.alone')
          ) : (
            t('agent.access.never')
          )}
        </button>
        {asks && (
          <small>
            {l.categoria === 'comandos'
              ? t('agent.access.how.commands')
              : l.categoria === 'mensagens'
                ? t('agent.access.how.messages')
                : t('agent.access.how.change')}
          </small>
        )}
        {reason === l.id && (
          <small role="status" className="pf-porque">
            {v.motivo}
          </small>
        )}
      </span>
    )
  }
  const sites = agente.sitesLiberados
  const rules = agente.autonomia.regras.length
  const section = (id: string, title: string, summary: string, body: ReactNode) => {
    const openItem = openItems.includes(id)
    return (
      <div className="pf-dobra">
        <button
          type="button"
          aria-expanded={openItem}
          onClick={() => setOpenItems((a) => (openItem ? a.filter((x) => x !== id) : [...a, id]))}
        >
          <Icon nome={openItem ? 'baixo' : 'direita'} tamanho={14} />
          <strong>{title}</strong>
          <span>{summary}</span>
        </button>
        {openItem && <div className="pf-dobra-corpo">{body}</div>}
      </div>
    )
  }
  return (
    <div className="pf-estreita larga">
      <AgentAutonomy agente={agente} readOnly={readOnly} />
      <section className="pf-secao">
        <div className="pf-titulo">
          <h2>{t('agent.access.canUse', { name: agente.nome })}</h2>
          <span className="pf-fraco">
            {t('agent.access.offDefault', { n: outside, total: lines.length })}
          </span>
          <Save {...estado} />
          <span className="tm-folga" />
          {!readOnly && (
            <button
              type="button"
              className="tm-link pf-pequeno"
              onClick={() => go(`/w/${agente.workspaceId}/ajustes/apps`)}
            >
              {t('agent.access.connectApp')}
            </button>
          )}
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
            {lines.map((l) => {
              const app = l.id.startsWith('app:')
              const openItem = !readOnly && (l.valor !== l.padrao || openItems.includes(l.id))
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
                    {openItem ? (
                      <Segmented<Access>
                        rotulo={t(app ? 'agent.access.appLabel' : 'agent.access.groupLabel', {
                          name: l.nome,
                        })}
                        valor={l.valor}
                        opcoes={(['nenhum', 'ler', 'escrever'] as const).map((v) => ({
                          valor: v,
                          texto: level(v, app),
                        }))}
                        muda={(v) => salva({ acessos: { ...agente.acessos, [l.id]: v } })}
                      />
                    ) : (
                      <span className="pf-nivel">
                        {level(l.valor, app)}
                        {!readOnly && (
                          <button
                            type="button"
                            className="tm-link sublinhado pf-pequeno"
                            aria-label={t(app ? 'agent.access.appLabel' : 'agent.access.groupLabel', {
                              name: l.nome,
                            })}
                            onClick={() => setOpenItems((a) => [...a, l.id])}
                          >
                            {t('agent.access.change')}
                          </button>
                        )}
                      </span>
                    )}
                  </td>
                  <td>{how(l)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </section>
      <div className="pf-dobras">
        {section(
          'sites',
          t('agent.access.sites.title'),
          sites === null
            ? t('agent.access.sites.anyShort')
            : plural('agent.access.sites.count', sites.length),
          <ReleasedSites agente={agente} readOnly={readOnly} />,
        )}
        {section(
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
                  <Icon nome="ok" tamanho={15} className="papel-texto-pronto" />
                  <code>{f}</code>
                  <span className="tm-folga" />
                  {!readOnly && (
                    <button
                      type="button"
                      className="botao-icone"
                      aria-label={t('agent.access.always.revoke', { name: f })}
                      onClick={() => salva({ sempreAprovado: agente.sempreAprovado.filter((x) => x !== f) })}
                    >
                      <Icon nome="x" tamanho={15} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ),
        )}
        {section(
          'regras',
          t('agent.autonomy.rules', { name: agente.nome }),
          rules ? String(rules) : t('agent.access.always.nothing'),
          <>
            <Rules
              politica={agente.autonomia}
              herdadas={
                inheritance(
                  panel.workspace.ajustes.autonomia,
                  panel.setores.find((s) => s.id === agente.setorId),
                ).regras
              }
              desativado={readOnly || !panel.permissoes.includes('autonomia.gerenciar')}
              muda={(p) => salva({ autonomia: p })}
            />
            <p className="pf-fraco">{t('agent.autonomy.effect')}</p>
            <Effect camadas={layers} />
          </>,
        )}
      </div>
    </div>
  )
}

function ReleasedSites({ agente, readOnly }: { agente: Ag; readOnly: boolean }) {
  const { t } = useT()
  const { salva, estado } = useSave(agente)
  const [fresh, setNew] = useState('')
  const sites = agente.sitesLiberados
  const add = () => {
    const d = fresh
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '')
    if (!d) return
    salva({ sitesLiberados: [...new Set([...(sites ?? []), d])] })
    setNew('')
  }
  return (
    <>
      <Save {...estado} />
      <Segmented
        rotulo={t('agent.access.sites.label')}
        valor={sites === null ? 'todos' : 'lista'}
        opcoes={[
          { valor: 'todos', texto: t('agent.access.sites.any') },
          { valor: 'lista', texto: t('agent.access.sites.only') },
        ]}
        muda={(v) => salva({ sitesLiberados: v === 'todos' ? null : (sites ?? []) })}
        desligado={readOnly}
      />
      {sites !== null && (
        <>
          <ul className="pf-simples">
            {sites.map((d) => (
              <li key={d}>
                <Icon nome="globo" tamanho={15} />
                <span className="item-nome">{d}</span>
                <span className="espaco" />
                {!readOnly && (
                  <button
                    type="button"
                    className="botao-icone"
                    aria-label={t('agent.access.sites.remove', { domain: d })}
                    onClick={() => salva({ sitesLiberados: sites.filter((x) => x !== d) })}
                  >
                    <Icon nome="x" tamanho={15} />
                  </button>
                )}
              </li>
            ))}
            {sites.length === 0 && <li className="discreto">{t('agent.access.sites.none')}</li>}
          </ul>
          {!readOnly && (
            <>
              <form
                className="linha"
                onSubmit={(e) => {
                  e.preventDefault()
                  add()
                }}
              >
                <input
                  value={fresh}
                  onChange={(e) => setNew(e.target.value)}
                  placeholder={t('agent.access.sites.placeholder')}
                  aria-label={t('agent.access.sites.domainLabel')}
                />
                <Button pequeno type="submit" disabled={!fresh.trim()}>
                  {t('agent.access.sites.allow')}
                </Button>
              </form>
              <p className="discreto pequeno">{t('agent.access.sites.hint')}</p>
            </>
          )}
        </>
      )}
    </>
  )
}
