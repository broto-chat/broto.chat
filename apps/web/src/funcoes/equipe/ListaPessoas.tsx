import type { Agent } from '@broto/types'
import { useState } from 'react'
import { api, type Member, type TeamUsage } from '../../cliente/api'
import { go } from '../../cliente/route'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { mergeNames } from '../../comum/team'
import { useLoad } from '../../ganchos/load'
import { Broto } from '../../primitivas/Broto'
import { Choice } from '../../primitivas/Choice'
import { ChooseColor } from '../../primitivas/ChooseColor'
import { Menu } from '../../primitivas/Menu'
import { Modal } from '../../primitivas/Modal'
import { noticesNotify, notifyError } from '../../primitivas/Notices'
import { AvatarPerson, DepartmentMark, dinheiro, ROLE_NAME } from '../../primitivas/People'

export function NovoSetor({ agentes: iniciais = [], fecha }: { agentes?: Agent[]; fecha: () => void }) {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const [nome, setNome] = useState('')
  const [cor, setCor] = useState('violet')
  const [resp, setResp] = useState(eu)
  const [sel, setSel] = useState<Set<string>>(new Set(iniciais.map((a) => a.id)))
  const [erro, setErro] = useState('')
  if (!painel) return null
  const cria = async () => {
    if (!nome.trim()) {
      setErro(t('team.newDept.nameRequired'))
      return
    }
    try {
      const s = await api.criaSetor(ws, {
        nome: nome.trim(),
        cor,
        responsavelId: resp || null,
        agentes: [...sel],
      })
      noticesNotify(
        sel.size
          ? t('team.newDept.createdWith', {
              name: s.nome,
              names: mergeNames(painel.agentes.filter((a) => sel.has(a.id)).map((a) => a.nome)),
            })
          : t('team.newDept.created', { name: s.nome }),
        { desfazer: () => api.apagaSetor(ws, s.id).then(() => {}) },
      )
      fecha()
    } catch (e) {
      setErro((e as Error).message)
    }
  }
  return (
    <Modal
      titulo={t('team.newDept.title')}
      texto={t('team.newDept.text')}
      fecha={fecha}
      rodape={
        <>
          {erro && <span className="erro-texto pequeno">{erro}</span>}
          <span className="espaco" />
          <button type="button" className="botao botao-fantasma" onClick={fecha}>
            {t('team.common.cancel')}
          </button>
          <button type="button" className="botao botao-principal" onClick={cria}>
            {t('team.newDept.create')}
          </button>
        </>
      }
    >
      <form
        className="form-setor"
        onSubmit={(e) => {
          e.preventDefault()
          cria()
        }}
      >
        <label className="campo">
          <span className="campo-rotulo">{t('team.common.name')}</span>
          <input
            value={nome}
            maxLength={40}
            placeholder={t('team.newDept.placeholder')}
            onChange={(e) => setNome(e.target.value)}
            required
          />
        </label>
        <div className="campo">
          <span className="campo-rotulo">{t('team.newDept.color')}</span>
          <ChooseColor cor={cor} muda={setCor} />
        </div>
        <div className="campo">
          <span className="campo-rotulo">{t('team.newDept.owner')}</span>
          <Choice
            rotulo={t('team.newDept.ownerLabel')}
            valor={resp}
            muda={setResp}
            cheia
            opcoes={[
              { valor: '', rotulo: t('team.newDept.nobody') },
              ...painel.membros.map((m) => ({
                valor: m.id,
                rotulo: m.id === eu ? t('team.org.youSuffix', { name: m.nome }) : m.nome,
                sub: ROLE_NAME[m.cargo],
                marca: <AvatarPerson nome={m.nome} tamanho={18} />,
              })),
            ]}
          />
        </div>
        {painel.agentes.length > 0 && (
          <fieldset className="campo">
            <legend className="campo-rotulo">{t('team.list.agents')}</legend>
            <div className="escolhe-agentes">
              {painel.agentes.map((a) => {
                const atual = painel.setores.find((s) => s.id === a.setorId)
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
                        {atual
                          ? t('team.newDept.today', { name: atual.nome })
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

export function ListaPessoas() {
  const { t, plural } = useT()
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const [uso, setUso] = useState<TeamUsage | null>(null)
  const [editando, setEditando] = useState<Member | null>(null)
  useLoad(() => {
    api
      .usoEquipe(ws)
      .then(setUso)
      .catch(() => {})
  }, [ws])
  if (!painel) return null
  const gerencia = painel.permissoes.includes('pessoas.gerenciar')
  return (
    <div className="tm-rolagem">
      <div className="tm-coluna tm-pessoas-coluna">
        <div className="tm-resumo">
          <span>
            {t('team.people.summary', {
              people: plural('team.count.people', painel.membros.length),
              agents: plural('team.count.agents', painel.agentes.length),
            })}
          </span>
          <span className="tm-folga" />
          <button type="button" className="tm-link" onClick={() => go(`/w/${ws}/ajustes/pessoas`)}>
            {t('team.people.settings')}
          </button>
        </div>
        <div className="tm-pessoas">
          <div className="tm-pessoa tm-cabeca">
            <span>{t('team.people.col.person')}</span>
            <span>{t('team.people.col.roles')}</span>
            <span>{t('team.people.col.looksAfter')}</span>
            <span>{t('team.people.col.usage')}</span>
            <span />
          </div>
          {painel.membros.map((m) => {
            const u = uso?.pessoas.find((x) => x.pessoaId === m.id)
            const cuida = painel.agentes.filter((a) => a.responsavelId === m.id)
            const lidera = painel.setores.filter((s) => s.responsavelId === m.id || s.substitutoId === m.id)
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
                    const c = painel.cargosTime.find((x) => x.id === id)
                    return c ? (
                      <span key={id} className="tm-chip">
                        {c.nome}
                      </span>
                    ) : null
                  })}
                  {lidera.map((s) => (
                    <span key={s.id} className="tm-chip">
                      {t('team.people.leadsChip', { name: s.nome })}
                    </span>
                  ))}
                </span>
                <span className="tm-cuida">
                  {cuida.length > 0 && (
                    <>
                      <span className="tm-pilha">
                        {cuida.slice(0, 5).map((a) => (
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
                        {cuida.length === 1 ? cuida[0]?.nome : plural('team.count.agents', cuida.length)}
                      </small>
                    </>
                  )}
                </span>
                <span>{u ? <BarraUso gasto={u.gastoMes} limite={u.limite} /> : null}</span>
                <span className="tm-acoes">
                  <Menu
                    rotulo={t('team.list.options', { name: m.nome })}
                    itens={[
                      ...(gerencia
                        ? [
                            {
                              rotulo: t('team.people.changeRoles'),
                              icone: 'escudo' as const,
                              faz: () => setEditando(m),
                            },
                          ]
                        : []),
                      {
                        rotulo: t('team.people.seeUsage'),
                        icone: 'grafico',
                        faz: () => go(`/w/${ws}/equipe/governanca`),
                      },
                      ...(cuida.length
                        ? [
                            {
                              rotulo: t('team.people.orgChartOf', {
                                name: m.nome.split(' ')[0] ?? m.nome,
                              }),
                              icone: 'grade' as const,
                              faz: () => go(`/w/${ws}/equipe/organograma`),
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
      {editando && <CargosDaPessoa membro={editando} fecha={() => setEditando(null)} />}
    </div>
  )
}

export function BarraUso({ gasto, limite }: { gasto: number; limite: number | null }) {
  const { t } = useT()
  const pct = limite ? Math.min(1, gasto / limite) : 0
  const nivel = !limite ? 'livre' : pct >= 1 ? 'no-limite' : pct >= 0.8 ? 'perto' : 'ok'
  return (
    <span className={`uso-pessoa nivel-${nivel}`}>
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
          <span style={{ width: `${Math.max(2, pct * 100)}%` }} />
        </span>
      )}
    </span>
  )
}

export function CargosDaPessoa({ membro, fecha }: { membro: Member; fecha: () => void }) {
  const { t, plural } = useT()
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const [sel, setSel] = useState(new Set(membro.cargos))
  if (!painel) return null
  const meus = new Set(painel.permissoes)
  const salva = async () => {
    try {
      const antes = membro.cargos
      await api.mudaCargosDe(ws, membro.id, [...sel])
      noticesNotify(t('team.roles.updated', { name: membro.nome }), {
        desfazer: () => api.mudaCargosDe(ws, membro.id, antes).then(() => {}),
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
          <button type="button" className="botao botao-principal" onClick={salva}>
            {t('team.common.save')}
          </button>
        </>
      }
    >
      {painel.cargosTime.length === 0 ? (
        <p className="discreto">
          {t('team.roles.none')}{' '}
          <button type="button" className="link-botao" onClick={() => go(`/w/${ws}/ajustes/cargos`)}>
            {t('team.roles.settingsLink')}
          </button>
          .
        </p>
      ) : (
        <div className="lista-marcavel">
          {painel.cargosTime.map((c) => {
            const naoPosso = c.permissoes.some((p) => !meus.has(p)) && !membro.cargos.includes(c.id)
            return (
              <label key={c.id} className={`linha-marcavel ${naoPosso ? 'desativada' : ''}`}>
                <input
                  type="checkbox"
                  className="caixinha"
                  disabled={naoPosso}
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
                    {naoPosso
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
