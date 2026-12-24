import { agentColor } from '@broto/tokens'
import { type Agent, type AutonomyPolicy, type Department, modeName, policySummary } from '@broto/types'
import { type DragEvent, useState } from 'react'
import { api, type RoutineDetail } from '../../cliente/api'
import { go } from '../../cliente/route'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { TimePorModelo, usePodeMontarTime } from '../../comum/TimePorModelo'
import { changeInBatch, manage, mergeNames } from '../../comum/team'
import { useLoad } from '../../ganchos/load'
import { ChooseMode, Effect, Rules, Temporary } from '../../primitivas/Autonomy'
import { Broto } from '../../primitivas/Broto'
import { Button } from '../../primitivas/base'
import { Choice } from '../../primitivas/Choice'
import { ChooseColor } from '../../primitivas/ChooseColor'
import { Icon } from '../../primitivas/Icon'
import { Menu } from '../../primitivas/Menu'
import { Confirm, Modal } from '../../primitivas/Modal'
import { noticesNotify, notifyError } from '../../primitivas/Notices'
import { AvatarPerson, DepartmentMark, miniAgentOptions, peopleOptions } from '../../primitivas/People'
import { useCanaisDosAgentes } from './Lista'
import { NovoSetor } from './ListaPessoas'

const TIPO = 'application/x-broto-setor'

export function Setores() {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const mapa = useCanaisDosAgentes()
  const [rotinas, setRotinas] = useState<RoutineDetail[]>([])
  const [novo, setNovo] = useState(false)
  const [modelo, setModelo] = useState(false)
  const podeMontar = usePodeMontarTime()
  useLoad(
    () =>
      api
        .rotinas(ws)
        .then(setRotinas)
        .catch(() => {}),
    [ws],
    { aviso: (a) => a.tipo === 'rotina' },
  )
  if (!painel) return null
  const organiza = painel.permissoes.includes('equipe.organizar')
  const sem = painel.agentes.filter((a) => !painel.setores.some((s) => s.id === a.setorId))
  return (
    <section className="setores-equipe">
      <div className="setores-barra">
        <p className="discreto">{t('team.dept.intro')}</p>
        <span className="espaco" />
        {podeMontar && painel.setores.length > 0 && (
          <Button pequeno onClick={() => setModelo(true)}>
            {t('team.template.use')}
          </Button>
        )}
        {organiza && (
          <Button icone="mais" pequeno onClick={() => setNovo(true)}>
            {t('team.newDept.title')}
          </Button>
        )}
      </div>
      {painel.setores.length === 0 ? (
        <div className="setores-vazio">
          <span className="setores-vazio-icone">
            <Icon nome="pilha" tamanho={22} />
          </span>
          <h2>{t('team.dept.emptyTitle')}</h2>
          <p className="discreto">{organiza ? t('team.dept.emptyOrg') : t('team.dept.emptyNo')}</p>
          {organiza && (
            <Button tipo="principal" icone="mais" onClick={() => setNovo(true)}>
              {t('team.dept.createFirst')}
            </Button>
          )}
          {podeMontar && <Button onClick={() => setModelo(true)}>{t('team.template.use')}</Button>}
        </div>
      ) : (
        <div className="grade-setores">
          {painel.setores.map((s, i) => (
            <CartaoSetor
              key={s.id}
              setor={s}
              primeiro={i === 0}
              ultimo={i === painel.setores.length - 1}
              canais={mapa?.canais ?? []}
              rotinas={rotinas}
            />
          ))}
          <SemSetor agentes={sem} />
        </div>
      )}
      {novo && <NovoSetor fecha={() => setNovo(false)} />}
      {modelo && <TimePorModelo fecha={() => setModelo(false)} />}
    </section>
  )
}

function useSoltaAgente(setorId: string | null) {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const [sobre, setSobre] = useState(false)
  return {
    sobre,
    props: {
      onDragOver: (e: DragEvent) => {
        if (!e.dataTransfer.types.includes(TIPO)) return
        e.preventDefault()
        setSobre(true)
      },
      onDragLeave: () => setSobre(false),
      onDrop: (e: DragEvent) => {
        setSobre(false)
        const id = e.dataTransfer.getData(TIPO)
        const a = painel?.agentes.find((x) => x.id === id)
        if (!a || !painel || a.setorId === setorId) return
        e.preventDefault()
        if (!manage(painel, eu, a))
          return noticesNotify(t('team.org.onlyOwnerDepartment', { name: a.nome }), { erro: true })
        const s = painel.setores.find((x) => x.id === setorId)
        changeInBatch([a], { setorId }, (names) =>
          s ? t('team.dept.dropMoved', { names, department: s.nome }) : t('team.dept.dropLeft', { names }),
        )
      },
    },
  }
}

function ChipAgente({ agente: a }: { agente: Agent }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const vivo = a.estado === 'working' || a.estado === 'thinking'
  return (
    <button
      type="button"
      className={`chip-agente ${a.pausado ? 'pausado' : ''}`}
      draggable
      onDragStart={(e) => e.dataTransfer.setData(TIPO, a.id)}
      onClick={() => go(`/w/${ws}/a/${a.id}`)}
      data-dica={t('team.dept.chipTip', { who: `${a.nome}${a.funcao ? ` · ${a.funcao}` : ''}` })}
    >
      <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={18} />
      {a.nome}
      <span
        className={`ponto-estado ${a.pausado ? 'ponto-neutro' : vivo ? 'ponto-ao-vivo' : 'ponto-pronto'}`}
      />
    </button>
  )
}

function CartaoSetor({
  setor: s,
  primeiro,
  ultimo,
  canais,
  rotinas,
}: {
  setor: Department
  primeiro: boolean
  ultimo: boolean
  canais: { id: string; nome: string; agentes: string[] }[]
  rotinas: RoutineDetail[]
}) {
  const { t, plural } = useT()
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const solta = useSoltaAgente(s.id)
  const [edita, setEdita] = useState(false)
  const [apaga, setApaga] = useState(false)
  const [todasRotinas, setTodasRotinas] = useState(false)
  const [autonomia, setAutonomia] = useState(false)
  if (!painel) return null
  const organiza = painel.permissoes.includes('equipe.organizar')
  const lidera = s.responsavelId === eu || s.substitutoId === eu
  const posso = organiza || lidera
  const agentes = painel.agentes.filter((a) => a.setorId === s.id)
  const ids = new Set(agentes.map((a) => a.id))
  const pessoas = painel.membros.filter(
    (m) =>
      m.id === s.responsavelId || m.id === s.substitutoId || agentes.some((a) => a.responsavelId === m.id),
  )
  const doSetor = canais.filter((c) => c.agentes.some((id) => ids.has(id)))
  const suas = rotinas.filter((r) => ids.has(r.agenteId) && r.ativa)
  const semSupervisor = s.supervisorId
    ? agentes.filter((a) => a.id !== s.supervisorId && a.respondeA !== s.supervisorId)
    : []

  const muda = async (d: Parameters<typeof api.mudaSetor>[2], texto: string) => {
    const antes = Object.fromEntries(Object.keys(d).map((k) => [k, s[k as keyof Department]]))
    try {
      await api.mudaSetor(ws, s.id, d)
      noticesNotify(texto, { desfazer: () => api.mudaSetor(ws, s.id, antes).then(() => {}) })
    } catch (e) {
      notifyError(e)
    }
  }
  const nome = (id: string) =>
    id === eu ? t('team.map.you') : (painel.membros.find((m) => m.id === id)?.nome ?? '?')

  const ordena = async (passo: number) => {
    const ids2 = painel.setores.map((x) => x.id)
    const i = ids2.indexOf(s.id)
    ids2.splice(i, 1)
    ids2.splice(i + passo, 0, s.id)
    await api.ordenaSetores(ws, ids2).catch(notifyError)
  }

  return (
    <article
      className={`cartao-setor ${solta.sobre ? 'alvo-drop' : ''}`}
      {...solta.props}
      style={{ '--cor-setor': agentColor[s.cor] ?? agentColor.violet } as never}
    >
      <header className="cartao-setor-topo">
        <span className="setor-icone">
          <DepartmentMark setor={s} tamanho={12} />
        </span>
        <div className="cartao-setor-titulo">
          <h2>{s.nome}</h2>
          <p className="discreto pequeno">
            {plural('team.count.people', pessoas.length)} · {plural('team.count.agents', agentes.length)}
          </p>
        </div>
        {posso && (
          <Menu
            rotulo={t('team.list.options', { name: s.nome })}
            itens={[
              { rotulo: t('team.dept.edit'), icone: 'lapis', faz: () => setEdita(true) },
              ...(organiza
                ? [
                    {
                      rotulo: t('team.dept.moveUp'),
                      icone: 'cima' as const,
                      desativado: primeiro,
                      faz: () => ordena(-1),
                    },
                    {
                      rotulo: t('team.dept.moveDown'),
                      icone: 'baixo' as const,
                      desativado: ultimo,
                      faz: () => ordena(1),
                    },
                    {
                      rotulo: t('team.dept.delete'),
                      icone: 'lixo' as const,
                      perigo: true,
                      separa: true,
                      faz: () => setApaga(true),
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
            {posso ? (
              <Choice
                rotulo={t('team.dept.ownerLabel', { name: s.nome })}
                tamanho="p"
                valor={s.responsavelId ?? ''}
                muda={(v) =>
                  muda(
                    { responsavelId: v || null },
                    v
                      ? t('team.dept.ownerSet', { who: nome(v), name: s.nome })
                      : t('team.dept.ownerNone', { name: s.nome }),
                  )
                }
                opcoes={peopleOptions(painel.membros, eu, [{ valor: '', rotulo: t('team.dept.nobody') }])}
              />
            ) : (
              <span>{s.responsavelId ? nome(s.responsavelId) : t('team.dept.nobody')}</span>
            )}
          </dd>
        </div>
        <div>
          <dt>{t('team.dept.substitute')}</dt>
          <dd>
            {posso ? (
              <Choice
                rotulo={t('team.dept.substituteLabel', { name: s.nome })}
                tamanho="p"
                valor={s.substitutoId ?? ''}
                muda={(v) =>
                  muda(
                    { substitutoId: v || null },
                    v
                      ? t('team.dept.substituteSet', { who: nome(v), name: s.nome })
                      : t('team.dept.substituteNone', { name: s.nome }),
                  )
                }
                opcoes={peopleOptions(
                  painel.membros.filter((m) => m.id !== s.responsavelId),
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
              <Icon nome="ajuda" tamanho={12} />
            </span>
          </dt>
          <dd>
            {posso ? (
              <Choice
                rotulo={t('team.dept.supervisorLabel', { name: s.nome })}
                tamanho="p"
                valor={s.supervisorId ?? ''}
                muda={(v) => {
                  const a = painel.agentes.find((x) => x.id === v)
                  muda(
                    { supervisorId: v || null },
                    a
                      ? plural('team.dept.supervisorSet', agentes.filter((x) => x.id !== a.id).length, {
                          department: s.nome,
                          name: a.nome,
                        })
                      : t('team.dept.supervisorNone', { department: s.nome }),
                  )
                }}
                opcoes={miniAgentOptions(agentes, [{ valor: '', rotulo: t('team.dept.none') }])}
              />
            ) : (
              <span>{painel.agentes.find((a) => a.id === s.supervisorId)?.nome ?? t('team.dept.none')}</span>
            )}
          </dd>
        </div>
        <div className="campo-largo">
          <dt>
            {t('team.dept.autonomy')}
            <span className="dica-mini" data-dica={t('team.dept.autonomyTip')}>
              <Icon nome="ajuda" tamanho={12} />
            </span>
          </dt>
          <dd className="linha">
            <span>{policySummary(s.autonomia)}</span>
            {painel.permissoes.includes('autonomia.gerenciar') ? (
              <button type="button" className="link-botao pequeno" onClick={() => setAutonomia(true)}>
                {t('team.dept.adjust')}
              </button>
            ) : null}
          </dd>
        </div>
        <div className="campo-largo">
          <dt>{t('team.list.agents')}</dt>
          <dd className="chips">
            {agentes.length ? (
              agentes.map((a) => <ChipAgente key={a.id} agente={a} />)
            ) : (
              <span className="discreto">{t('team.org.dragHere')}</span>
            )}
          </dd>
        </div>
        <div className="campo-largo">
          <dt>{t('team.list.people')}</dt>
          <dd className="chips">
            {pessoas.length ? (
              pessoas.map((m) => (
                <span key={m.id} className="chip-pessoa">
                  <AvatarPerson nome={m.nome} tamanho={16} /> {m.id === eu ? t('team.map.you') : m.nome}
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
            {doSetor.length ? (
              doSetor.map((c) => (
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
            {suas.length ? (
              <ul className="rotinas-setor">
                {(todasRotinas ? suas : suas.slice(0, 3)).map((r) => (
                  <li key={r.id}>
                    <Icon nome="relogio" tamanho={12} /> {r.nome}{' '}
                    <span className="discreto">· {r.descricao}</span>
                  </li>
                ))}
                {suas.length > 3 && (
                  <li>
                    <button
                      type="button"
                      className="link-botao pequeno"
                      onClick={() => setTodasRotinas((v) => !v)}
                    >
                      {todasRotinas
                        ? t('team.dept.showLess')
                        : plural('team.dept.moreRoutines', suas.length - 3)}
                    </button>
                  </li>
                )}
              </ul>
            ) : (
              <span className="discreto">{t('team.dept.noRoutines')}</span>
            )}
          </dd>
        </div>
      </dl>

      {(!s.responsavelId || !s.substitutoId || semSupervisor.length > 0) && (
        <footer className="cartao-setor-lacunas">
          {!s.responsavelId && (
            <p>
              <Icon nome="aviso" tamanho={13} /> {t('team.dept.gapOwner')}
            </p>
          )}
          {s.responsavelId && !s.substitutoId && (
            <p>
              <Icon nome="aviso" tamanho={13} /> {t('team.dept.gapSubstitute')}
            </p>
          )}
          {semSupervisor.length > 0 && (
            <p>
              <Icon nome="aviso" tamanho={13} />{' '}
              {plural('team.dept.gapSupervisor', semSupervisor.length, {
                names: mergeNames(semSupervisor.map((a) => a.nome)),
              })}
              {posso && (
                <button
                  type="button"
                  className="link-botao"
                  onClick={() =>
                    changeInBatch(semSupervisor, { respondeA: s.supervisorId }, (names) =>
                      plural('team.dept.applied', semSupervisor.length, { names }),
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
      {edita && <EditaSetor setor={s} fecha={() => setEdita(false)} />}
      {autonomia && <AutonomiaSetor setor={s} fecha={() => setAutonomia(false)} />}
      {apaga && (
        <Confirm
          titulo={t('team.dept.deleteTitle', { name: s.nome })}
          texto={
            <>
              {t('team.dept.deleteBefore', { n: agentes.length })}{' '}
              <strong>{t('team.list.noDepartment')}</strong>
              {t('team.dept.deleteAfter')}
            </>
          }
          acao={t('team.dept.delete')}
          fecha={() => setApaga(false)}
          confirma={async () => {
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

function SemSetor({ agentes }: { agentes: Agent[] }) {
  const { t, plural } = useT()
  const solta = useSoltaAgente(null)
  return (
    <article className={`cartao-setor sem-setor ${solta.sobre ? 'alvo-drop' : ''}`} {...solta.props}>
      <header className="cartao-setor-topo">
        <span className="setor-icone neutro">
          <Icon nome="pessoas" tamanho={14} />
        </span>
        <div className="cartao-setor-titulo">
          <h2>{t('team.list.noDepartment')}</h2>
          <p className="discreto pequeno">{plural('team.count.agents', agentes.length)}</p>
        </div>
      </header>
      {agentes.length ? (
        <div className="chips">
          {agentes.map((a) => (
            <ChipAgente key={a.id} agente={a} />
          ))}
        </div>
      ) : (
        <p className="discreto pequeno">{t('team.dept.dragToPut')}</p>
      )}
    </article>
  )
}

function EditaSetor({ setor: s, fecha }: { setor: Department; fecha: () => void }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const [nome, setNome] = useState(s.nome)
  const [cor, setCor] = useState(s.cor)
  const [erro, setErro] = useState('')
  const salva = async () => {
    try {
      await api.mudaSetor(ws, s.id, { nome: nome.trim(), cor })
      fecha()
    } catch (e) {
      setErro((e as Error).message)
    }
  }
  return (
    <Modal
      titulo={t('team.dept.editTitle')}
      fecha={fecha}
      rodape={
        <>
          {erro && <span className="erro-texto pequeno">{erro}</span>}
          <span className="espaco" />
          <button type="button" className="botao botao-fantasma" onClick={fecha}>
            {t('team.common.cancel')}
          </button>
          <button type="button" className="botao botao-principal" onClick={salva} disabled={!nome.trim()}>
            {t('team.common.save')}
          </button>
        </>
      }
    >
      <form
        className="form-setor"
        onSubmit={(e) => {
          e.preventDefault()
          salva()
        }}
      >
        <label className="campo">
          <span className="campo-rotulo">{t('team.common.name')}</span>
          <input value={nome} maxLength={40} onChange={(e) => setNome(e.target.value)} required />
        </label>
        <div className="campo">
          <span className="campo-rotulo">{t('team.newDept.color')}</span>
          <ChooseColor cor={cor} muda={setCor} />
        </div>
      </form>
    </Modal>
  )
}

function AutonomiaSetor({ setor: s, fecha }: { setor: Department; fecha: () => void }) {
  const { t, plural } = useT()
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const [pol, setPol] = useState<AutonomyPolicy>(s.autonomia)
  const [salvando, setSalvando] = useState(false)
  if (!painel) return null
  const wsPol = painel.workspace.ajustes.autonomia
  const n = painel.agentes.filter((a) => a.setorId === s.id).length
  const salva = async () => {
    setSalvando(true)
    try {
      await api.mudaSetor(ws, s.id, { autonomia: pol })
      noticesNotify(t('team.dept.autonomySaved', { name: s.nome, summary: policySummary(pol) }), {
        desfazer: () => api.mudaSetor(ws, s.id, { autonomia: s.autonomia }).then(() => {}),
      })
      fecha()
    } catch (e) {
      notifyError(e)
    } finally {
      setSalvando(false)
    }
  }
  return (
    <Modal
      titulo={t('team.dept.autonomyTitle', { name: s.nome })}
      texto={plural('team.dept.autonomyText', n, { ceiling: modeName(wsPol.teto).toLowerCase() })}
      largura="largo"
      fecha={fecha}
      rodape={
        <>
          <Button tipo="fantasma" onClick={fecha}>
            {t('team.common.cancel')}
          </Button>
          <Button tipo="principal" disabled={salvando} onClick={salva}>
            {t('team.common.save')}
          </Button>
        </>
      }
    >
      <ChooseMode
        valor={pol.modo}
        herdado={{ modo: wsPol.modo, de: t('team.dept.fromWorkspace') }}
        teto={wsPol.teto}
        muda={(m) => setPol({ ...pol, modo: m })}
      />
      <Temporary politica={pol} teto={wsPol.teto} muda={setPol} />
      <Rules
        politica={pol}
        herdadas={wsPol.regras.map((r) => ({ ...r, de: t('team.dept.workspace') }))}
        muda={setPol}
      />
      <p className="secao-titulo">{t('team.dept.effect')}</p>
      <Effect
        compacto
        camadas={{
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
