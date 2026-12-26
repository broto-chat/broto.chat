import { FIELD_NAME, type ManagementChange, readableValue, screenLocale } from '@broto/types'
import { useState } from 'react'
import { api } from '../../client/api'
import { useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { changeSummary } from '../../common/Management'
import { useUndoableAgent } from '../../common/undoableAgent'
import { useUndoableRoutine } from '../../common/undoableRoutine'
import { useFetched } from '../../hooks/fetched'
import { Broto } from '../../primitives/Broto'
import { Button, Empty, initial, Label } from '../../primitives/base'
import { Choice } from '../../primitives/Choice'
import { Icon } from '../../primitives/Icon'
import { Loaded } from '../../primitives/Loaded'
import { HistoryTabs } from './HistoryTabs'
import { SettingsTop } from './SettingsTop'

const hour = (ms: number) =>
  new Date(ms).toLocaleTimeString(screenLocale(), { hour: '2-digit', minute: '2-digit' })

function byDay(list: ManagementChange[]) {
  const groups: { dia: string; em: number; itens: ManagementChange[] }[] = []
  for (const m of list) {
    const day = new Date(m.criadoEm).toDateString()
    const current = groups.at(-1)
    if (current?.dia === day) current.itens.push(m)
    else groups.push({ dia: day, em: m.criadoEm, itens: [m] })
  }
  return groups
}

function dayName(t: ReturnType<typeof useT>['t'], ms: number) {
  const day = new Date(ms).toDateString()
  if (day === new Date().toDateString()) return t('settings.history.today')
  if (day === new Date(Date.now() - 86_400_000).toDateString()) return t('settings.history.yesterday')
  return new Date(ms).toLocaleDateString(screenLocale(), { day: 'numeric', month: 'long' })
}

export function HistorySection() {
  const { t } = useT()
  const panel = useAppState((e) => e.painel)
  const ws = panel?.workspace.id ?? ''
  const [filter, setFilter] = useState('')
  const [openItem, setOpenItem] = useState<string | null>(null)
  const [error, setError] = useState<{ id: string; texto: string } | null>(null)
  const changes = useFetched(
    () => (ws ? api.mudancas(ws, filter || undefined) : new Promise<ManagementChange[]>(() => {})),
    [ws, filter],
    { aviso: (a) => a.tipo === 'mudanca' },
  )
  const mayUndoRoutine = useUndoableRoutine(Boolean(changes.data?.some((m) => m.alvoTipo === 'rotina')))
  const mayUndoAgent = useUndoableAgent()
  if (!panel) return null
  const agent = (id: string | null) => panel.agentes.find((a) => a.id === id)
  const person = (id: string | null) => panel.membros.find((m) => m.id === id)
  const undo = async (m: ManagementChange) => {
    setError(null)
    try {
      await api.desfazMudanca(ws, m.id)
    } catch (x) {
      setError({ id: m.id, texto: (x as Error).message })
    }
  }
  return (
    <>
      <SettingsTop titulo={t('settings.history.title')} texto={t('settings.history.hint')}>
        <Choice
          rotulo={t('settings.history.filter')}
          tamanho="p"
          valor={filter}
          muda={setFilter}
          opcoes={[
            { valor: '', rotulo: t('settings.history.filter.all') },
            { valor: ws, rotulo: t('settings.history.filter.workspace') },
            ...panel.agentes.map((a) => ({ valor: a.id, rotulo: a.nome })),
            ...panel.membros.map((x) => ({ valor: x.id, rotulo: x.nome })),
            ...panel.setores.map((x) => ({
              valor: x.id,
              rotulo: t('settings.history.filter.sector', { nome: x.nome }),
            })),
            ...panel.cargosTime.map((x) => ({
              valor: x.id,
              rotulo: t('settings.history.filter.role', { nome: x.nome }),
            })),
          ]}
        />
      </SettingsTop>
      <HistoryTabs atual="historico" />
      <Loaded work={changes} level="h2" loading={<p className="discreto">{t('settings.history.loading')}</p>}>
        {(list) =>
          list.length === 0 ? (
            <Empty
              titulo={t('settings.history.empty.title')}
              texto={t('settings.history.empty.hint')}
              estado="idle"
            />
          ) : (
            byDay(list).map((group) => (
              <section key={group.dia} className="grupo-ajustes">
                <h3>{dayName(t, group.em)}</h3>
                <ul className="historico-lista">
                  {group.itens.map((m) => {
                    const agentEntry = m.autorTipo === 'agent' ? agent(m.autorId) : undefined
                    const p = m.autorTipo === 'person' ? person(m.autorId) : undefined
                    const inName = m.autorTipo === 'agent' ? person(m.emNomeDe) : undefined
                    const doOpen = openItem === m.id
                    const fields =
                      m.acao === 'apagar'
                        ? Object.entries(m.antes ?? {})
                            .filter(([, v]) => v === null || typeof v !== 'object')
                            .map(([k]) => k)
                        : Object.keys(m.depois)
                    const withoutRollback =
                      m.acao === 'apagar' && ['cofre', 'conexao', 'maquina'].includes(m.alvoTipo)
                    return (
                      <li key={m.id} className={m.desfeitaEm ? 'desfeita' : ''}>
                        <div className="historico-linha">
                          <span className="historico-autor" title={agentEntry?.nome ?? p?.nome ?? ''}>
                            {agentEntry ? (
                              <Broto
                                cor={agentEntry.cor}
                                agenteId={agentEntry.id}
                                expressao={agentEntry.expressao}
                                tamanho={22}
                              />
                            ) : (
                              <span className="avatar-pessoa pequeno">{initial(p?.nome ?? '?')}</span>
                            )}
                          </span>
                          <button
                            type="button"
                            className="historico-texto"
                            aria-expanded={doOpen}
                            onClick={() => setOpenItem(doOpen ? null : m.id)}
                          >
                            <span>
                              <strong>{agentEntry?.nome ?? p?.nome ?? t('settings.history.someone')}</strong>{' '}
                              {changeSummary(m).replace(/^./, (x) => x.toLowerCase())}
                              {m.desfeitaEm && <Label papel="neutro">{t('settings.history.undone')}</Label>}
                            </span>
                            <span className="discreto pequeno">
                              {hour(m.criadoEm)}
                              {inName ? t('settings.history.onBehalf', { nome: inName.nome }) : ''}
                              {m.propostaId ? t('settings.history.byProposal') : ''}
                              {m.motivo ? ` · ${m.motivo}` : ''}
                            </span>
                          </button>
                          {!m.desfeitaEm &&
                            m.acao !== 'desfazer' &&
                            !withoutRollback &&
                            (m.alvoTipo !== 'rotina' || mayUndoRoutine(m.alvoId)) &&
                            (m.alvoTipo !== 'agente' || m.acao !== 'criar' || mayUndoAgent(m.alvoId)) && (
                              <Button pequeno tipo="fantasma" icone="desfazer" onClick={() => undo(m)}>
                                {t('settings.history.undo')}
                              </Button>
                            )}
                        </div>
                        {error?.id === m.id && <p className="erro-texto pequeno">{error.texto}</p>}
                        {doOpen && (
                          <dl className="historico-diff">
                            {fields.map((k) => (
                              <div key={k}>
                                <dt>{FIELD_NAME[k] ?? k}</dt>
                                {m.antes && (
                                  <dd className="antes">
                                    <Icon nome="menos" tamanho={11} />{' '}
                                    <code>{readableValue(m.antes[k])}</code>
                                  </dd>
                                )}
                                <dd className="depois">
                                  <Icon nome="mais" tamanho={11} /> <code>{readableValue(m.depois[k])}</code>
                                </dd>
                              </div>
                            ))}
                          </dl>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </section>
            ))
          )
        }
      </Loaded>
    </>
  )
}
