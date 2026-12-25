import type { Agent } from '@broto/types'
import { useState } from 'react'
import { api, type Member } from '../../client/api'
import { go } from '../../client/route'
import { useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { mergeNames } from '../../common/team'
import { useFetched } from '../../hooks/fetched'
import { Broto } from '../../primitives/Broto'
import { Choice } from '../../primitives/Choice'
import { ChooseColor } from '../../primitives/ChooseColor'
import { Menu } from '../../primitives/Menu'
import { Modal } from '../../primitives/Modal'
import { noticesNotify, notifyError } from '../../primitives/Notices'
import { AvatarPerson, DepartmentMark, dinheiro, ROLE_NAME } from '../../primitives/People'
import { Failure } from '../../primitives/States'

export function NewDepartment({ agentes: initial = [], fecha }: { agentes?: Agent[]; fecha: () => void }) {
  const { t } = useT()
  const panel = useAppState((e) => e.painel)
  const ws = useAppState((e) => e.ws) as string
  const eu = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  const [nome, setName] = useState('')
  const [color, setColor] = useState('violet')
  const [response, setResponse] = useState(eu)
  const [sel, setSel] = useState<Set<string>>(new Set(initial.map((a) => a.id)))
  const [error, setError] = useState('')
  if (!panel) return null
  const create = async () => {
    if (!nome.trim()) {
      setError(t('team.newDept.nameRequired'))
      return
    }
    try {
      const s = await api.criaSetor(ws, {
        nome: nome.trim(),
        cor: color,
        responsavelId: response || null,
        agentes: [...sel],
      })
      noticesNotify(
        sel.size
          ? t('team.newDept.createdWith', {
              name: s.nome,
              names: mergeNames(panel.agentes.filter((a) => sel.has(a.id)).map((a) => a.nome)),
            })
          : t('team.newDept.created', { name: s.nome }),
        { desfazer: () => api.apagaSetor(ws, s.id).then(() => {}) },
      )
      fecha()
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <Modal
      titulo={t('team.newDept.title')}
      texto={t('team.newDept.text')}
      fecha={fecha}
      rodape={
        <>
          {error && <span className="erro-texto pequeno">{error}</span>}
          <span className="espaco" />
          <button type="button" className="botao botao-fantasma" onClick={fecha}>
            {t('team.common.cancel')}
          </button>
          <button type="button" className="botao botao-principal" onClick={create}>
            {t('team.newDept.create')}
          </button>
        </>
      }
    >
      <form
        className="form-setor"
        onSubmit={(e) => {
          e.preventDefault()
          create()
        }}
      >
        <label className="campo">
          <span className="campo-rotulo">{t('team.common.name')}</span>
          <input
            value={nome}
            maxLength={40}
            placeholder={t('team.newDept.placeholder')}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </label>
        <div className="campo">
          <span className="campo-rotulo">{t('team.newDept.color')}</span>
          <ChooseColor cor={color} muda={setColor} />
        </div>
        <div className="campo">
          <span className="campo-rotulo">{t('team.newDept.owner')}</span>
          <Choice
            rotulo={t('team.newDept.ownerLabel')}
            valor={response}
            muda={setResponse}
            cheia
            opcoes={[
              { valor: '', rotulo: t('team.newDept.nobody') },
              ...panel.membros.map((m) => ({
                valor: m.id,
                rotulo: m.id === eu ? t('team.org.youSuffix', { name: m.nome }) : m.nome,
                sub: ROLE_NAME[m.cargo],
                marca: <AvatarPerson nome={m.nome} tamanho={18} />,
              })),
            ]}
          />
        </div>
        {panel.agentes.length > 0 && (
          <fieldset className="campo">
            <legend className="campo-rotulo">{t('team.list.agents')}</legend>
            <div className="escolhe-agentes">
              {panel.agentes.map((a) => {
                const current = panel.setores.find((s) => s.id === a.setorId)
                return (
                  <label key={a.id} className={`escolhe-agente ${sel.has(a.id) ? 'sel' : ''}`}>
                    <input
                      type="checkbox"
                      className="caixinha"
                      checked={sel.has(a.id)}
                      onChange={() =>
                        setSel((s) => {
                          const n = new Set(s)
                          if (n.has(a.id)) n.delete(a.id)
                          else n.add(a.id)
                          return n
                        })
                      }
                    />
                    <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={22} />
                    <span className="escolhe-agente-nomes">
                      <strong>{a.nome}</strong>
                      <span className="discreto pequeno">
                        {current
                          ? t('team.newDept.today', { name: current.nome })
                          : a.funcao || t('team.newDept.noDepartment')}
                      </span>
                    </span>
                  </label>
                )
              })}
            </div>
          </fieldset>
        )}
      </form>
    </Modal>
  )
}

export function PeopleList() {
  const { t, plural } = useT()
  const panel = useAppState((e) => e.painel)
  const ws = useAppState((e) => e.ws) as string
  const eu = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  const [editing, setEditing] = useState<Member | null>(null)
  const spending = useFetched(() => api.usoEquipe(ws), [ws])
  const usage = spending.data
  if (!panel) return null
  const manage = panel.permissoes.includes('pessoas.gerenciar')
  return (
    <div className="tm-rolagem">
      <div className="tm-coluna tm-pessoas-coluna">
        <div className="tm-resumo">
          <span>
            {plural('team.people.summary', panel.membros.length, {
              people: plural('team.count.people', panel.membros.length),
              agents: plural('team.count.agents', panel.agentes.length),
            })}
          </span>
          <span className="tm-folga" />
          <button type="button" className="tm-link" onClick={() => go(`/w/${ws}/ajustes/pessoas`)}>
            {t('team.people.settings')}
          </button>
        </div>
        {spending.failed && <Failure aoTentar={spending.retry} />}
        <div className="tm-pessoas">
          <div className="tm-pessoa tm-cabeca">
            <span>{t('team.people.col.person')}</span>
            <span>{t('team.people.col.roles')}</span>
            <span>{t('team.people.col.looksAfter')}</span>
            <span>{t('team.people.col.usage')}</span>
            <span />
          </div>
          {panel.membros.map((m) => {
            const u = usage?.pessoas.find((x) => x.pessoaId === m.id)
            const handles = panel.agentes.filter((a) => a.responsavelId === m.id)
            const lead = panel.setores.filter((s) => s.responsavelId === m.id || s.substitutoId === m.id)
            return (
              <div key={m.id} className="tm-pessoa">
                <span className="tm-pessoa-quem">
                  <AvatarPerson nome={m.nome} tamanho={32} voce={m.id === eu} />
                  <span>
                    <strong>{m.id === eu ? t('team.org.youSuffix', { name: m.nome }) : m.nome}</strong>
                    <small>{m.email}</small>
                  </span>
                </span>
                <span className="tm-cargos">
                  <span className="tm-chip">{ROLE_NAME[m.cargo]}</span>
                  {m.cargos.map((id) => {
                    const c = panel.cargosTime.find((x) => x.id === id)
                    return c ? (
                      <span key={id} className="tm-chip">
                        {c.nome}
                      </span>
                    ) : null
                  })}
                  {lead.map((s) => (
                    <span key={s.id} className="tm-chip">
                      {t('team.people.leadsChip', { name: s.nome })}
                    </span>
                  ))}
                </span>
                <span className="tm-cuida">
                  {handles.length > 0 && (
                    <>
                      <span className="tm-pilha">
                        {handles.slice(0, 5).map((a) => (
                          <Broto
                            key={a.id}
                            cor={a.cor}
                            agenteId={a.id}
                            expressao={a.expressao}
                            tamanho={20}
                          />
                        ))}
                      </span>
                      <small>
                        {handles.length === 1
                          ? handles[0]?.nome
                          : plural('team.count.agents', handles.length)}
                      </small>
                    </>
                  )}
                </span>
                <span>{u ? <PeopleListUsageBar gasto={u.gastoMes} limite={u.limite} /> : null}</span>
                <span className="tm-acoes">
                  <Menu
                    rotulo={t('team.list.options', { name: m.nome })}
                    itens={[
                      ...(manage
                        ? [
                            {
                              rotulo: t('team.people.changeRoles'),
                              icone: 'escudo',
                              faz: () => setEditing(m),
                            },
                          ]
                        : []),
                      {
                        rotulo: t('team.people.seeUsage'),
                        icone: 'grafico',
                        faz: () => go(`/w/${ws}/equipe/governanca`),
                      },
                      ...(handles.length
                        ? [
                            {
                              rotulo: t('team.people.orgChartOf', {
                                name: m.nome.split(' ')[0] ?? m.nome,
                              }),
                              icone: 'grade',
                              faz: () => go(`/w/${ws}/equipe/organograma/${m.id}`),
                            },
                          ]
                        : []),
                    ]}
                  />
                </span>
              </div>
            )
          })}
        </div>
      </div>
      {editing && <PersonRoles membro={editing} fecha={() => setEditing(null)} />}
    </div>
  )
}

export function PeopleListUsageBar({ gasto, limite }: { gasto: number; limite: number | null }) {
  const { t } = useT()
  const percent = limite ? Math.min(1, gasto / limite) : 0
  const level = !limite ? 'livre' : percent >= 1 ? 'no-limite' : percent >= 0.8 ? 'perto' : 'ok'
  return (
    <span className={`uso-pessoa nivel-${level}`}>
      <span className="uso-pessoa-textos">
        <strong>≈ {dinheiro(gasto)}</strong>
        <span className="discreto">
          {limite ? ` ${t('team.usage.of', { limit: dinheiro(limite) })}` : ` · ${t('team.usage.noCap')}`}
        </span>
      </span>
      {limite !== null && (
        // biome-ignore lint/a11y/useSemanticElements: own bar; the browser <meter> does not paint the same everywhere
        <span
          className="uso-pessoa-trilho"
          role="meter"
          aria-valuemin={0}
          aria-valuemax={limite}
          aria-valuenow={Math.round(gasto * 100) / 100}
          aria-label={t('team.usage.meter')}
        >
          <span style={{ width: `${Math.max(2, percent * 100)}%` }} />
        </span>
      )}
    </span>
  )
}

export function PersonRoles({ membro, fecha }: { membro: Member; fecha: () => void }) {
  const { t, plural } = useT()
  const panel = useAppState((e) => e.painel)
  const ws = useAppState((e) => e.ws) as string
  const [sel, setSel] = useState(new Set(membro.cargos))
  if (!panel) return null
  const my = new Set(panel.permissoes)
  const save = async () => {
    try {
      const before = membro.cargos
      await api.mudaCargosDe(ws, membro.id, [...sel])
      noticesNotify(t('team.roles.updated', { name: membro.nome }), {
        desfazer: () => api.mudaCargosDe(ws, membro.id, before).then(() => {}),
      })
      fecha()
    } catch (e) {
      notifyError(e)
    }
  }
  return (
    <Modal
      titulo={t('team.roles.title', { name: membro.nome })}
      texto={t('team.roles.text', { role: ROLE_NAME[membro.cargo] })}
      fecha={fecha}
      rodape={
        <>
          <span className="espaco" />
          <button type="button" className="botao botao-fantasma" onClick={fecha}>
            {t('team.common.cancel')}
          </button>
          <button type="button" className="botao botao-principal" onClick={save}>
            {t('team.common.save')}
          </button>
        </>
      }
    >
      {panel.cargosTime.length === 0 ? (
        <p className="discreto">
          {t('team.roles.none')}{' '}
          <button type="button" className="link-botao" onClick={() => go(`/w/${ws}/ajustes/cargos`)}>
            {t('team.roles.settingsLink')}
          </button>
          .
        </p>
      ) : (
        <div className="lista-marcavel">
          {panel.cargosTime.map((c) => {
            const cannot = c.permissoes.some((p) => !my.has(p)) && !membro.cargos.includes(c.id)
            return (
              <label key={c.id} className={`linha-marcavel ${cannot ? 'desativada' : ''}`}>
                <input
                  type="checkbox"
                  className="caixinha"
                  disabled={cannot}
                  checked={sel.has(c.id)}
                  onChange={() =>
                    setSel((s) => {
                      const n = new Set(s)
                      if (n.has(c.id)) n.delete(c.id)
                      else n.add(c.id)
                      return n
                    })
                  }
                />
                <DepartmentMark setor={c} />
                <span className="linha-marcavel-textos">
                  <strong>{c.nome}</strong>
                  <span className="discreto pequeno">
                    {cannot
                      ? t('team.roles.cannotGrant')
                      : c.descricao || plural('team.roles.permissions', c.permissoes.length)}
                  </span>
                </span>
              </label>
            )
          })}
        </div>
      )}
    </Modal>
  )
}
