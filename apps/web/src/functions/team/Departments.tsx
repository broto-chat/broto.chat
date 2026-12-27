import { agentColor } from '@broto/tokens'
import { type Agent, type AutonomyPolicy, type Department, modeName, policySummary } from '@broto/types'
import { type DragEvent, useState } from 'react'
import { api, type RoutineDetail } from '../../client/api'
import { go } from '../../client/route'
import { useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { TeamByModel, useCanBuildTeam } from '../../common/TeamByModel'
import { changeInBatch, manage, mergeNames } from '../../common/team'
import { useFetched } from '../../hooks/fetched'
import { ChooseMode, Effect, Rules, Temporary } from '../../primitives/Autonomy'
import { Broto } from '../../primitives/Broto'
import { Button } from '../../primitives/base'
import { Choice } from '../../primitives/Choice'
import { ChooseColor } from '../../primitives/ChooseColor'
import { Icon } from '../../primitives/Icon'
import { Loaded, type Loading } from '../../primitives/Loaded'
import { Menu } from '../../primitives/Menu'
import { Confirm, Modal } from '../../primitives/Modal'
import { noticesNotify, notifyError } from '../../primitives/Notices'
import { AvatarPerson, DepartmentMark, miniAgentOptions, peopleOptions } from '../../primitives/People'
import { Failure } from '../../primitives/States'
import { useAgentChannels } from './List'
import { NewDepartment } from './PeopleList'

const TYPE = 'application/x-broto-setor'

export function Departments() {
  const { t } = useT()
  const panel = useAppState((e) => e.painel)
  const ws = useAppState((e) => e.ws) as string
  const map = useAgentChannels()
  const [fresh, setNew] = useState(false)
  const [model, setModel] = useState(false)
  const canBuild = useCanBuildTeam()
  const routines = useFetched(() => api.rotinas(ws), [ws], { aviso: (a) => a.tipo === 'rotina' })
  if (!panel) return null
  const organize = panel.permissoes.includes('equipe.organizar')
  const without = panel.agentes.filter((a) => !panel.setores.some((s) => s.id === a.setorId))
  return (
    <section className="setores-equipe">
      <div className="setores-barra">
        <p className="discreto">{t('team.dept.intro')}</p>
        <span className="espaco" />
        {canBuild && panel.setores.length > 0 && (
          <Button pequeno onClick={() => setModel(true)}>
            {t('team.template.use')}
          </Button>
        )}
        {organize && (
          <Button icone="mais" pequeno onClick={() => setNew(true)}>
            {t('team.newDept.title')}
          </Button>
        )}
      </div>
      {panel.setores.length === 0 ? (
        <div className="setores-vazio">
          <span className="setores-vazio-icone">
            <Icon name="pilha" size={22} />
          </span>
          <h2>{t('team.dept.emptyTitle')}</h2>
          <p className="discreto">{organize ? t('team.dept.emptyOrg') : t('team.dept.emptyNo')}</p>
          {organize && (
            <Button tipo="principal" icone="mais" onClick={() => setNew(true)}>
              {t('team.dept.createFirst')}
            </Button>
          )}
          {canBuild && <Button onClick={() => setModel(true)}>{t('team.template.use')}</Button>}
        </div>
      ) : (
        <>
          {routines.failed && <Failure level="h2" onTry={routines.retry} />}
          <div className="grade-setores">
            {panel.setores.map((s, i) => (
              <DepartmentCard
                key={s.id}
                department={s}
                first={i === 0}
                last={i === panel.setores.length - 1}
                channels={map?.canais ?? []}
                routines={routines}
              />
            ))}
            <WithoutDepartment agents={without} />
          </div>
        </>
      )}
      {fresh && <NewDepartment onClose={() => setNew(false)} />}
      {model && <TeamByModel onClose={() => setModel(false)} />}
    </section>
  )
}

function useDropAgent(departmentId: string | null) {
  const { t } = useT()
  const panel = useAppState((e) => e.painel)
  const eu = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  const [about, setAbout] = useState(false)
  return {
    sobre: about,
    props: {
      onDragOver: (e: DragEvent) => {
        if (!e.dataTransfer.types.includes(TYPE)) return
        e.preventDefault()
        setAbout(true)
      },
      onDragLeave: () => setAbout(false),
      onDrop: (e: DragEvent) => {
        setAbout(false)
        const id = e.dataTransfer.getData(TYPE)
        const a = panel?.agentes.find((x) => x.id === id)
        if (!a || !panel || a.setorId === departmentId) return
        e.preventDefault()
        if (!manage(panel, eu, a))
          return noticesNotify(t('team.org.onlyOwnerDepartment', { name: a.nome }), { erro: true })
        const s = panel.setores.find((x) => x.id === departmentId)
        changeInBatch([a], { setorId: departmentId }, (names) =>
          s ? t('team.dept.dropMoved', { names, department: s.nome }) : t('team.dept.dropLeft', { names }),
        )
      },
    },
  }
}

function ChipAgent({ agent: a }: { agent: Agent }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const alive = a.estado === 'working' || a.estado === 'thinking'
  return (
    <button
      type="button"
      className={`chip-agente ${a.pausado ? 'pausado' : ''}`}
      draggable
      onDragStart={(e) => e.dataTransfer.setData(TYPE, a.id)}
      onClick={() => go(`/w/${ws}/a/${a.id}`)}
      data-dica={t('team.dept.chipTip', { who: `${a.nome}${a.funcao ? ` · ${a.funcao}` : ''}` })}
    >
      <Broto color={a.cor} agentId={a.id} expression={a.expressao} size={18} />
      {a.nome}
      <span
        className={`ponto-estado ${a.pausado ? 'ponto-neutro' : alive ? 'ponto-ao-vivo' : 'ponto-pronto'}`}
      />
    </button>
  )
}

function DepartmentCard({
  department: s,
  first,
  last,
  channels,
  routines,
}: {
  department: Department
  first: boolean
  last: boolean
  channels: { id: string; nome: string; agentes: string[] }[]
  routines: Loading<RoutineDetail[]>
}) {
  const { t, plural } = useT()
  const panel = useAppState((e) => e.painel)
  const ws = useAppState((e) => e.ws) as string
  const eu = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  const drop = useDropAgent(s.id)
  const [edit, setEdit] = useState(false)
  const [remove, setDelete] = useState(false)
  const [allRoutines, setAllRoutines] = useState(false)
  const [autonomy, setAutonomy] = useState(false)
  if (!panel) return null
  const organize = panel.permissoes.includes('equipe.organizar')
  const lead = s.responsavelId === eu || s.substitutoId === eu
  const can = organize || lead
  const agents = panel.agentes.filter((a) => a.setorId === s.id)
  const ids = new Set(agents.map((a) => a.id))
  const people = panel.membros.filter(
    (m) =>
      m.id === s.responsavelId || m.id === s.substitutoId || agents.some((a) => a.responsavelId === m.id),
  )
  const ofDepartment = channels.filter((c) => c.agentes.some((id) => ids.has(id)))
  const your = (routines.data ?? []).filter((r) => ids.has(r.agenteId) && r.ativa)
  const withoutSupervisor = s.supervisorId
    ? agents.filter((a) => a.id !== s.supervisorId && a.respondeA !== s.supervisorId)
    : []

  const change = async (d: Parameters<typeof api.mudaSetor>[2], text: string) => {
    const before = Object.fromEntries(Object.keys(d).map((k) => [k, s[k as keyof Department]]))
    try {
      await api.mudaSetor(ws, s.id, d)
      noticesNotify(text, { desfazer: () => api.mudaSetor(ws, s.id, before).then(() => {}) })
    } catch (e) {
      notifyError(e)
    }
  }
  const nome = (id: string) =>
    id === eu ? t('team.map.you') : (panel.membros.find((m) => m.id === id)?.nome ?? '?')

  const sort = async (step: number) => {
    const ids2 = panel.setores.map((x) => x.id)
    const i = ids2.indexOf(s.id)
    ids2.splice(i, 1)
    ids2.splice(i + step, 0, s.id)
    await api.ordenaSetores(ws, ids2).catch(notifyError)
  }

  return (
    <article
      className={`cartao-setor ${drop.sobre ? 'alvo-drop' : ''}`}
      {...drop.props}
      style={{ '--cor-setor': agentColor[s.cor] ?? agentColor.violet } as never}
    >
      <header className="cartao-setor-topo">
        <span className="setor-icone">
          <DepartmentMark department={s} size={12} />
        </span>
        <div className="cartao-setor-titulo">
          <h2>{s.nome}</h2>
          <p className="discreto pequeno">
            {plural('team.count.people', people.length)} · {plural('team.count.agents', agents.length)}
          </p>
        </div>
        {can && (
          <Menu
            label={t('team.list.options', { name: s.nome })}
            items={[
              { rotulo: t('team.dept.edit'), icone: 'lapis', faz: () => setEdit(true) },
              ...(organize
                ? [
                    {
                      rotulo: t('team.dept.moveUp'),
                      icone: 'cima',
                      desativado: first,
                      faz: () => sort(-1),
                    },
                    {
                      rotulo: t('team.dept.moveDown'),
                      icone: 'baixo',
                      desativado: last,
                      faz: () => sort(1),
                    },
                    {
                      rotulo: t('team.dept.delete'),
                      icone: 'lixo',
                      perigo: true,
                      separa: true,
                      faz: () => setDelete(true),
                    },
                  ]
                : []),
            ]}
          />
        )}
      </header>

      <dl className="cartao-setor-campos">
        <div>
          <dt>{t('team.list.col.owner')}</dt>
          <dd>
            {can ? (
              <Choice
                label={t('team.dept.ownerLabel', { name: s.nome })}
                size="p"
                value={s.responsavelId ?? ''}
                onChange={(v) =>
                  change(
                    { responsavelId: v || null },
                    v
                      ? t('team.dept.ownerSet', { who: nome(v), name: s.nome })
                      : t('team.dept.ownerNone', { name: s.nome }),
                  )
                }
                options={peopleOptions(panel.membros, eu, [{ valor: '', rotulo: t('team.dept.nobody') }])}
              />
            ) : (
              <span>{s.responsavelId ? nome(s.responsavelId) : t('team.dept.nobody')}</span>
            )}
          </dd>
        </div>
        <div>
          <dt>{t('team.dept.substitute')}</dt>
          <dd>
            {can ? (
              <Choice
                label={t('team.dept.substituteLabel', { name: s.nome })}
                size="p"
                value={s.substitutoId ?? ''}
                onChange={(v) =>
                  change(
                    { substitutoId: v || null },
                    v
                      ? t('team.dept.substituteSet', { who: nome(v), name: s.nome })
                      : t('team.dept.substituteNone', { name: s.nome }),
                  )
                }
                options={peopleOptions(
                  panel.membros.filter((m) => m.id !== s.responsavelId),
                  eu,
                  [{ valor: '', rotulo: t('team.dept.nobody') }],
                )}
              />
            ) : (
              <span>{s.substitutoId ? nome(s.substitutoId) : t('team.dept.nobody')}</span>
            )}
          </dd>
        </div>
        <div>
          <dt>
            {t('team.dept.supervisor')}
            <span className="dica-mini" data-dica={t('team.dept.supervisorTip')}>
              <Icon name="ajuda" size={12} />
            </span>
          </dt>
          <dd>
            {can ? (
              <Choice
                label={t('team.dept.supervisorLabel', { name: s.nome })}
                size="p"
                value={s.supervisorId ?? ''}
                onChange={(v) => {
                  const a = panel.agentes.find((x) => x.id === v)
                  change(
                    { supervisorId: v || null },
                    a
                      ? plural('team.dept.supervisorSet', agents.filter((x) => x.id !== a.id).length, {
                          department: s.nome,
                          name: a.nome,
                        })
                      : t('team.dept.supervisorNone', { department: s.nome }),
                  )
                }}
                options={miniAgentOptions(agents, [{ valor: '', rotulo: t('team.dept.none') }])}
              />
            ) : (
              <span>{panel.agentes.find((a) => a.id === s.supervisorId)?.nome ?? t('team.dept.none')}</span>
            )}
          </dd>
        </div>
        <div className="campo-largo">
          <dt>
            {t('team.dept.autonomy')}
            <span className="dica-mini" data-dica={t('team.dept.autonomyTip')}>
              <Icon name="ajuda" size={12} />
            </span>
          </dt>
          <dd className="linha">
            <span>{policySummary(s.autonomia)}</span>
            {panel.permissoes.includes('autonomia.gerenciar') ? (
              <button type="button" className="link-botao pequeno" onClick={() => setAutonomy(true)}>
                {t('team.dept.adjust')}
              </button>
            ) : null}
          </dd>
        </div>
        <div className="campo-largo">
          <dt>{t('team.list.agents')}</dt>
          <dd className="chips">
            {agents.length ? (
              agents.map((a) => <ChipAgent key={a.id} agent={a} />)
            ) : (
              <span className="discreto">{t('team.org.dragHere')}</span>
            )}
          </dd>
        </div>
        <div className="campo-largo">
          <dt>{t('team.list.people')}</dt>
          <dd className="chips">
            {people.length ? (
              people.map((m) => (
                <span key={m.id} className="chip-pessoa">
                  <AvatarPerson name={m.nome} size={16} /> {m.id === eu ? t('team.map.you') : m.nome}
                </span>
              ))
            ) : (
              <span className="discreto">{t('team.dept.noPeople')}</span>
            )}
          </dd>
        </div>
        <div className="campo-largo">
          <dt>{t('team.dept.channels')}</dt>
          <dd className="chips">
            {ofDepartment.length ? (
              ofDepartment.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="chip-canal"
                  onClick={() => go(`/w/${ws}/c/${c.id}`)}
                >
                  # {c.nome}
                </button>
              ))
            ) : (
              <span className="discreto">{t('team.dept.noChannels')}</span>
            )}
          </dd>
        </div>
        <div className="campo-largo">
          <dt>{t('team.dept.routines')}</dt>
          <dd>
            {routines.failed ? (
              <span className="discreto">{t('ui.states.failedTitle')}</span>
            ) : (
              <Loaded work={routines}>
                {() =>
                  your.length ? (
                    <ul className="rotinas-setor">
                      {(allRoutines ? your : your.slice(0, 3)).map((r) => (
                        <li key={r.id}>
                          <Icon name="relogio" size={12} /> {r.nome}{' '}
                          <span className="discreto">· {r.descricao}</span>
                        </li>
                      ))}
                      {your.length > 3 && (
                        <li>
                          <button
                            type="button"
                            className="link-botao pequeno"
                            onClick={() => setAllRoutines((v) => !v)}
                          >
                            {allRoutines
                              ? t('team.dept.showLess')
                              : plural('team.dept.moreRoutines', your.length - 3)}
                          </button>
                        </li>
                      )}
                    </ul>
                  ) : (
                    <span className="discreto">{t('team.dept.noRoutines')}</span>
                  )
                }
              </Loaded>
            )}
          </dd>
        </div>
      </dl>

      {(!s.responsavelId || !s.substitutoId || withoutSupervisor.length > 0) && (
        <footer className="cartao-setor-lacunas">
          {!s.responsavelId && (
            <p>
              <Icon name="aviso" size={13} /> {t('team.dept.gapOwner')}
            </p>
          )}
          {s.responsavelId && !s.substitutoId && (
            <p>
              <Icon name="aviso" size={13} /> {t('team.dept.gapSubstitute')}
            </p>
          )}
          {withoutSupervisor.length > 0 && (
            <p>
              <Icon name="aviso" size={13} />{' '}
              {plural('team.dept.gapSupervisor', withoutSupervisor.length, {
                names: mergeNames(withoutSupervisor.map((a) => a.nome)),
              })}
              {can && (
                <button
                  type="button"
                  className="link-botao"
                  onClick={() =>
                    changeInBatch(withoutSupervisor, { respondeA: s.supervisorId }, (names) =>
                      plural('team.dept.applied', withoutSupervisor.length, { names }),
                    )
                  }
                >
                  {t('team.dept.apply')}
                </button>
              )}
            </p>
          )}
        </footer>
      )}
      {edit && <EditDepartment department={s} onClose={() => setEdit(false)} />}
      {autonomy && <DepartmentAutonomy department={s} onClose={() => setAutonomy(false)} />}
      {remove && (
        <Confirm
          title={t('team.dept.deleteTitle', { name: s.nome })}
          text={
            <>
              {t('team.dept.deleteBefore', { n: agents.length })}{' '}
              <strong>{t('team.list.noDepartment')}</strong>
              {t('team.dept.deleteAfter')}
            </>
          }
          action={t('team.dept.delete')}
          onClose={() => setDelete(false)}
          onConfirm={async () => {
            try {
              await api.apagaSetor(ws, s.id)
              noticesNotify(t('team.dept.deleted', { name: s.nome }))
            } catch (e) {
              notifyError(e)
            }
          }}
        />
      )}
    </article>
  )
}

function WithoutDepartment({ agents }: { agents: Agent[] }) {
  const { t, plural } = useT()
  const drop = useDropAgent(null)
  return (
    <article className={`cartao-setor sem-setor ${drop.sobre ? 'alvo-drop' : ''}`} {...drop.props}>
      <header className="cartao-setor-topo">
        <span className="setor-icone neutro">
          <Icon name="pessoas" size={14} />
        </span>
        <div className="cartao-setor-titulo">
          <h2>{t('team.list.noDepartment')}</h2>
          <p className="discreto pequeno">{plural('team.count.agents', agents.length)}</p>
        </div>
      </header>
      {agents.length ? (
        <div className="chips">
          {agents.map((a) => (
            <ChipAgent key={a.id} agent={a} />
          ))}
        </div>
      ) : (
        <p className="discreto pequeno">{t('team.dept.dragToPut')}</p>
      )}
    </article>
  )
}

function EditDepartment({ department: s, onClose }: { department: Department; onClose: () => void }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const [nome, setName] = useState(s.nome)
  const [color, setColor] = useState(s.cor)
  const [error, setError] = useState('')
  const save = async () => {
    try {
      await api.mudaSetor(ws, s.id, { nome: nome.trim(), cor: color })
      onClose()
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <Modal
      title={t('team.dept.editTitle')}
      onClose={onClose}
      footer={
        <>
          {error && <span className="erro-texto pequeno">{error}</span>}
          <span className="espaco" />
          <button type="button" className="botao botao-fantasma" onClick={onClose}>
            {t('team.common.cancel')}
          </button>
          <button type="button" className="botao botao-principal" onClick={save} disabled={!nome.trim()}>
            {t('team.common.save')}
          </button>
        </>
      }
    >
      <form
        className="form-setor"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <label className="campo">
          <span className="campo-rotulo">{t('team.common.name')}</span>
          <input value={nome} maxLength={40} onChange={(e) => setName(e.target.value)} required />
        </label>
        <div className="campo">
          <span className="campo-rotulo">{t('team.newDept.color')}</span>
          <ChooseColor color={color} onChange={setColor} />
        </div>
      </form>
    </Modal>
  )
}

function DepartmentAutonomy({ department: s, onClose }: { department: Department; onClose: () => void }) {
  const { t, plural } = useT()
  const panel = useAppState((e) => e.painel)
  const ws = useAppState((e) => e.ws) as string
  const [pol, setPol] = useState<AutonomyPolicy>(s.autonomia)
  const [saving, setSaving] = useState(false)
  if (!panel) return null
  const wsPol = panel.workspace.ajustes.autonomia
  const n = panel.agentes.filter((a) => a.setorId === s.id).length
  const save = async () => {
    setSaving(true)
    try {
      await api.mudaSetor(ws, s.id, { autonomia: pol })
      noticesNotify(t('team.dept.autonomySaved', { name: s.nome, summary: policySummary(pol) }), {
        desfazer: () => api.mudaSetor(ws, s.id, { autonomia: s.autonomia }).then(() => {}),
      })
      onClose()
    } catch (e) {
      notifyError(e)
    } finally {
      setSaving(false)
    }
  }
  return (
    <Modal
      title={t('team.dept.autonomyTitle', { name: s.nome })}
      text={plural('team.dept.autonomyText', n, { ceiling: modeName(wsPol.teto).toLowerCase() })}
      width="largo"
      onClose={onClose}
      footer={
        <>
          <Button tipo="fantasma" onClick={onClose}>
            {t('team.common.cancel')}
          </Button>
          <Button tipo="principal" disabled={saving} onClick={save}>
            {t('team.common.save')}
          </Button>
        </>
      }
    >
      <ChooseMode
        value={pol.modo}
        inherited={{ modo: wsPol.modo, de: t('team.dept.fromWorkspace') }}
        ceiling={wsPol.teto}
        onChange={(m) => setPol({ ...pol, modo: m })}
      />
      <Temporary policy={pol} ceiling={wsPol.teto} onChange={setPol} />
      <Rules
        policy={pol}
        inherited={wsPol.regras.map((r) => ({ ...r, de: t('team.dept.workspace') }))}
        onChange={setPol}
      />
      <p className="secao-titulo">{t('team.dept.effect')}</p>
      <Effect
        compact
        layers={{
          workspace: wsPol,
          setor: { nome: s.nome, politica: pol },
          agente: {
            nome: t('team.dept.agentName'),
            politica: { modo: null, regras: [], temporario: null },
            sempreAprovado: [],
          },
        }}
      />
    </Modal>
  )
}
