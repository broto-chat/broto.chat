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
  commands: 'comandos',
  web: 'internet',
  files: 'arquivos',
  tasks: 'tarefas',
  memory: 'conhecimento',
  wiki: 'conhecimento',
  computer: 'computador',
  cofre: 'segredos',
  gestao: 'gestao',
  apps: 'apps',
}

const ICON: Record<string, string> = {
  files: 'pasta',
  commands: 'terminal',
  web: 'globo',
  computer: 'computador',
  tasks: 'ok',
  memory: 'broto',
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

export function AccessTab({ agent, readOnly }: { agent: Ag; readOnly: boolean }) {
  const { t, plural } = useT()
  const panel = useAppState((e) => e.painel)
  const { salva, estado } = useSave(agent)
  const [openItems, setOpenItems] = useState<string[]>([])
  const [reason, setReason] = useState<string | null>(null)
  if (!panel) return null
  const mainId = panel.workspace.ajustes.principalId ?? null
  const layers = agentLayers(agent, panel.workspace, panel.setores)
  const lines: Line[] = [
    ...panel.grupos.map((g) => ({
      id: g.id,
      marca: <Icon name={ICON[g.id] ?? 'pilha'} size={18} />,
      nome: g.nome,
      sobre: g.descricao,
      categoria: CATEGORY[g.id] ?? 'apps',
      valor: effectiveAccess(agent, g.id, mainId),
      padrao: effectiveAccess({ id: agent.id, acessos: {} }, g.id, mainId),
      muda: 'write' as Access,
    })),
    ...panel.conexoes.map((c) => ({
      id: `app:${c.id}`,
      marca: <AppIcon app={c.app} name={c.nome} size={18} />,
      nome: c.nome,
      sobre:
        c.estado === 'connected'
          ? t('agent.access.appConnected')
          : c.estado === 'disconnected'
            ? t('agent.access.appOff')
            : t('agent.access.appAttention'),
      categoria: 'apps' as ActionCategory,
      valor: (agent.acessos[`app:${c.id}`] ?? 'none') as Access,
      padrao: 'none' as Access,
      muda: 'write' as Access,
    })),
  ]
  const outside = lines.filter((l) => l.valor !== l.padrao).length
  const level = (v: Access, app: boolean) =>
    v === 'none'
      ? t('agent.access.level.none')
      : v === 'read'
        ? t('agent.access.level.read')
        : app
          ? t('agent.access.level.change')
          : t('agent.access.level.write')
  const withoutMachine = !hasMachine(agent, panel.workspace, panel.maquinas)
  const how = (l: Line) => {
    if (l.id === 'computer' && withoutMachine)
      return (
        <span className="pf-como">
          <b>{t('agent.access.noMachine')}</b>
          {panel.permissoes.includes('maquinas.gerenciar') && (
            <button
              type="button"
              className="tm-link sublinhado pf-pequeno"
              onClick={() => go(`/w/${agent.workspaceId}/settings/machines`)}
            >
              {t('agent.access.addMachine')}
            </button>
          )}
        </span>
      )
    if (l.valor === 'none') return <span className="pf-fraco">{t('agent.access.never')}</span>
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
  const sites = agent.sitesLiberados
  const rules = agent.autonomia.regras.length
  const section = (id: string, title: string, summary: string, body: ReactNode) => {
    const openItem = openItems.includes(id)
    return (
      <div className="pf-dobra">
        <button
          type="button"
          aria-expanded={openItem}
          onClick={() => setOpenItems((a) => (openItem ? a.filter((x) => x !== id) : [...a, id]))}
        >
          <Icon name={openItem ? 'baixo' : 'direita'} size={14} />
          <strong>{title}</strong>
          <span>{summary}</span>
        </button>
        {openItem && <div className="pf-dobra-corpo">{body}</div>}
      </div>
    )
  }
  return (
    <div className="pf-estreita larga">
      <AgentAutonomy agent={agent} readOnly={readOnly} />
      <section className="pf-secao">
        <div className="pf-titulo">
          <h2>{t('agent.access.canUse', { name: agent.nome })}</h2>
          <span className="pf-fraco">
            {t('agent.access.offDefault', { n: outside, total: lines.length })}
          </span>
          <Save {...estado} />
          <span className="tm-folga" />
          {!readOnly && (
            <button
              type="button"
              className="tm-link pf-pequeno"
              onClick={() => go(`/w/${agent.workspaceId}/settings/apps`)}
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
                        label={t(app ? 'agent.access.appLabel' : 'agent.access.groupLabel', {
                          name: l.nome,
                        })}
                        value={l.valor}
                        options={(['none', 'read', 'write'] as const).map((v) => ({
                          valor: v,
                          texto: level(v, app),
                        }))}
                        onChange={(v) => salva({ acessos: { ...agent.acessos, [l.id]: v } })}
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
          <ReleasedSites agent={agent} readOnly={readOnly} />,
        )}
        {section(
          'sempre',
          t('agent.access.always.title'),
          agent.sempreAprovado.length === 0
            ? t('agent.access.always.nothing')
            : agent.sempreAprovado.join(', '),
          agent.sempreAprovado.length === 0 ? (
            <p className="pf-fraco">{t('agent.access.always.empty')}</p>
          ) : (
            <ul className="pf-simples">
              {agent.sempreAprovado.map((f) => (
                <li key={f}>
                  <Icon name="ok" size={15} className="papel-texto-pronto" />
                  <code>{f}</code>
                  <span className="tm-folga" />
                  {!readOnly && (
                    <button
                      type="button"
                      className="botao-icone"
                      aria-label={t('agent.access.always.revoke', { name: f })}
                      onClick={() => salva({ sempreAprovado: agent.sempreAprovado.filter((x) => x !== f) })}
                    >
                      <Icon name="x" size={15} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ),
        )}
        {section(
          'regras',
          t('agent.autonomy.rules', { name: agent.nome }),
          rules ? String(rules) : t('agent.access.always.nothing'),
          <>
            <Rules
              policy={agent.autonomia}
              inherited={
                inheritance(
                  panel.workspace.ajustes.autonomia,
                  panel.setores.find((s) => s.id === agent.setorId),
                ).regras
              }
              disabled={readOnly || !panel.permissoes.includes('autonomia.gerenciar')}
              onChange={(p) => salva({ autonomia: p })}
            />
            <p className="pf-fraco">{t('agent.autonomy.effect')}</p>
            <Effect layers={layers} />
          </>,
        )}
      </div>
    </div>
  )
}

function ReleasedSites({ agent, readOnly }: { agent: Ag; readOnly: boolean }) {
  const { t } = useT()
  const { salva, estado } = useSave(agent)
  const [fresh, setNew] = useState('')
  const sites = agent.sitesLiberados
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
        label={t('agent.access.sites.label')}
        value={sites === null ? 'todos' : 'lista'}
        options={[
          { valor: 'todos', texto: t('agent.access.sites.any') },
          { valor: 'lista', texto: t('agent.access.sites.only') },
        ]}
        onChange={(v) => salva({ sitesLiberados: v === 'todos' ? null : (sites ?? []) })}
        disabled={readOnly}
      />
      {sites !== null && (
        <>
          <ul className="pf-simples">
            {sites.map((d) => (
              <li key={d}>
                <Icon name="globo" size={15} />
                <span className="item-nome">{d}</span>
                <span className="espaco" />
                {!readOnly && (
                  <button
                    type="button"
                    className="botao-icone"
                    aria-label={t('agent.access.sites.remove', { domain: d })}
                    onClick={() => salva({ sitesLiberados: sites.filter((x) => x !== d) })}
                  >
                    <Icon name="x" size={15} />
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
