import {
  type AutonomyPolicy,
  CATEGORIES,
  effectiveMode,
  MODES,
  modeName,
  PRESETS,
  type WorkspacePolicy,
} from '@broto/types'
import { useState } from 'react'
import { api } from '../../client/api'
import { go } from '../../client/route'
import { reload, useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { agentLayers, ChooseMode, decideCategory, Effect, Rules, Temporary } from '../../primitives/Autonomy'
import { Broto } from '../../primitives/Broto'
import { Choice } from '../../primitives/Choice'
import { Line } from '../../primitives/Line'
import { Recolhivel } from '../../primitives/Recolhivel'
import { SettingsTop } from './SettingsTop'

export function AutonomySection() {
  const { t } = useT()
  const panel = useAppState((e) => e.painel)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('')
  if (!panel) return null
  const ws = panel.workspace
  const pol = ws.ajustes.autonomia
  const can = panel.permissoes.includes('workspace.ajustes')
  const save = async (p: Partial<WorkspacePolicy>) => {
    setError('')
    try {
      await api.ajusta(ws.id, { ajustes: { autonomia: { ...pol, ...p } } })
      await reload()
    } catch (x) {
      setError((x as Error).message)
    }
  }
  const current = PRESETS.find(
    (p) =>
      p.politica.modo === pol.modo &&
      JSON.stringify([...p.politica.regras].sort((a, b) => a.alvo.localeCompare(b.alvo))) ===
        JSON.stringify([...pol.regras].sort((a, b) => a.alvo.localeCompare(b.alvo))),
  )
  const sensitive = CATEGORIES.filter((c) => c.sensivel).map((c) => c.id)
  const demais = CATEGORIES.filter((c) => !c.sensivel).map((c) => c.id)
  const foge = (p: AutonomyPolicy) =>
    p.modo !== null || p.regras.length > 0 || Boolean(p.temporario && p.temporario.ate > Date.now())
  const outsideDepartments = panel.setores.filter((s) => foge(s.autonomia))
  const outsideAgents = panel.agentes.filter((a) => !a.arquivado && foge(a.autonomia))
  const summaryOf = (p: AutonomyPolicy) =>
    p.temporario && p.temporario.ate > Date.now()
      ? modeName(p.temporario.modo)
      : p.modo
        ? modeName(p.modo)
        : t('settings.autonomy.strays.rules')
  const agents = panel.agentes
    .filter((a) => !a.arquivado)
    .filter((a) => !filter || a.setorId === filter || (filter === 'sem' && !a.setorId))

  return (
    <>
      <SettingsTop titulo={t('settings.autonomy.title')} texto={t('settings.autonomy.hint')} />
      {!can && <p className="discreto">{t('settings.autonomy.viewOnly')}</p>}
      {error && (
        <p className="erro-texto" role="alert">
          {error}
        </p>
      )}
      <section className="grupo-ajustes aj-autonomia">
        <h3>{t('settings.autonomy.mode.title')}</h3>
        <p className="discreto pequeno">{t('settings.autonomy.mode.hint')}</p>
        <ChooseMode valor={pol.modo} desativado={!can} muda={(m) => m && save({ modo: m })} />
        <Temporary politica={pol} desativado={!can} muda={(p) => save({ temporario: p.temporario })} />
      </section>

      <section className="grupo-ajustes aj-sensiveis">
        <h3>{t('settings.autonomy.always.title')}</h3>
        <p className="discreto pequeno">{t('settings.autonomy.rules.hint')}</p>
        <Rules
          politica={pol}
          categorias={sensitive}
          desativado={!can}
          muda={(p) => save({ regras: p.regras })}
        />
        <Recolhivel titulo={t('settings.autonomy.more', { n: demais.length })}>
          <Rules
            politica={pol}
            categorias={demais}
            desativado={!can}
            muda={(p) => save({ regras: p.regras })}
          />
        </Recolhivel>
      </section>

      <section className="grupo-ajustes">
        <h3>{t('settings.autonomy.strays.title')}</h3>
        {outsideDepartments.length + outsideAgents.length === 0 ? (
          <p className="discreto pequeno">{t('settings.autonomy.strays.none')}</p>
        ) : (
          <div className="aj-fora">
            {outsideDepartments.map((s) => (
              <button key={s.id} type="button" onClick={() => go(`/w/${ws.id}/team/departments`)}>
                <strong>{s.nome}</strong>
                <small>{t('settings.autonomy.strays.department')}</small>
                <span className="pilula">{summaryOf(s.autonomia)}</span>
              </button>
            ))}
            {outsideAgents.map((a) => (
              <button key={a.id} type="button" onClick={() => go(`/w/${ws.id}/a/${a.id}/access`)}>
                <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={20} />
                <strong>{a.nome}</strong>
                <small>{a.funcao}</small>
                <span className="pilula">{summaryOf(a.autonomia)}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      <Recolhivel titulo={t('settings.autonomy.advanced')} resumo={t('settings.autonomy.advanced.hint')}>
        <section className="grupo-ajustes">
          <h3>{t('settings.autonomy.start')}</h3>
          <div className="presets">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`preset ${current?.id === p.id ? 'sel' : ''}`}
                disabled={!can}
                onClick={() => save({ ...p.politica })}
              >
                <span className="preset-nome">{p.nome}</span>
                <span className="preset-desc">{p.descricao}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="grupo-ajustes">
          <h3>{t('settings.autonomy.governance')}</h3>
          <div className="lista-ajustes">
            <Line titulo={t('settings.autonomy.ceiling.title')} texto={t('settings.autonomy.ceiling.hint')}>
              <Choice
                rotulo={t('settings.autonomy.ceiling.title')}
                desativado={!can}
                valor={pol.teto}
                opcoes={MODES.map((m) => ({ valor: m.id, rotulo: m.nome, sub: m.curto }))}
                muda={(v) => save({ teto: v })}
              />
            </Line>
            <Line titulo={t('settings.autonomy.checker.title')} texto={t('settings.autonomy.checker.hint')}>
              <Choice
                rotulo={t('settings.autonomy.checker.title')}
                desativado={!can}
                valor={pol.verificador ?? 'regras'}
                opcoes={[
                  {
                    valor: 'regras',
                    rotulo: t('settings.autonomy.checker.rules'),
                    sub: t('settings.autonomy.checker.rulesHint'),
                  },
                  {
                    valor: 'modelo',
                    rotulo: t('settings.autonomy.checker.model'),
                    sub: t('settings.autonomy.checker.modelHint'),
                  },
                ]}
                muda={(v) => save({ verificador: v })}
              />
            </Line>
            <Line titulo={t('settings.autonomy.expiry.title')} texto={t('settings.autonomy.expiry.hint')}>
              <Choice
                rotulo={t('settings.autonomy.expiry.label')}
                desativado={!can}
                valor={pol.expiraEm === null ? 'nunca' : String(pol.expiraEm)}
                opcoes={[
                  { valor: 'nunca', rotulo: t('settings.autonomy.expiry.never') },
                  { valor: '30', rotulo: t('settings.autonomy.expiry.30') },
                  { valor: '120', rotulo: t('settings.autonomy.expiry.120') },
                  { valor: '1440', rotulo: t('settings.autonomy.expiry.1440') },
                  { valor: '4320', rotulo: t('settings.autonomy.expiry.4320') },
                ]}
                muda={(v) => save({ expiraEm: v === 'nunca' ? null : Number(v) })}
              />
            </Line>
          </div>
        </section>

        <section className="grupo-ajustes">
          <div className="linha">
            <h3>{t('settings.autonomy.each')}</h3>
            <span className="espaco" />
            <Choice
              rotulo={t('settings.autonomy.filter')}
              tamanho="p"
              valor={filter}
              opcoes={[
                { valor: '', rotulo: t('settings.autonomy.filter.all') },
                ...panel.setores.map((s) => ({ valor: s.id, rotulo: s.nome })),
                { valor: 'sem', rotulo: t('settings.autonomy.filter.none') },
              ]}
              muda={setFilter}
            />
          </div>
          <table className="tabela-autonomia">
            <thead>
              <tr>
                <th>{t('settings.autonomy.col.agent')}</th>
                <th>{t('settings.autonomy.col.mode')}</th>
                <th>{t('settings.autonomy.col.from')}</th>
                {CATEGORIES.filter((c) => c.sensivel).map((c) => (
                  <th key={c.id}>{c.nome}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {agents.map((a) => {
                const cam = agentLayers(a, ws, panel.setores)
                const m = effectiveMode(cam)
                return (
                  <tr key={a.id}>
                    <td>
                      <button
                        type="button"
                        className="link-agente"
                        onClick={() => go(`/w/${ws.id}/a/${a.id}/access`)}
                      >
                        <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={20} />
                        {a.nome}
                      </button>
                    </td>
                    <td>
                      {modeName(m.modo)}
                      {m.limitado && (
                        <span className="discreto pequeno">{t('settings.autonomy.ceilingTag')}</span>
                      )}
                    </td>
                    <td className="discreto">
                      {m.origem === 'agente'
                        ? t('settings.autonomy.from.own')
                        : m.origem === 'setor'
                          ? panel.setores.find((s) => s.id === a.setorId)?.nome
                          : t('settings.autonomy.from.workspace')}
                    </td>
                    {CATEGORIES.filter((c) => c.sensivel).map((c) => {
                      const v = decideCategory(c.id, cam)
                      return (
                        <td key={c.id} title={v.motivo}>
                          <span className={`ponto-dec ef-${v.decisao}`}>
                            {v.decisao === 'permitir'
                              ? t('settings.autonomy.decision.allow')
                              : v.decisao === 'perguntar'
                                ? t('settings.autonomy.decision.ask')
                                : t('settings.autonomy.decision.never')}
                          </span>
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
          {agents.length === 0 && <p className="discreto">{t('settings.autonomy.noAgents')}</p>}
        </section>

        <section className="grupo-ajustes">
          <h3>{t('settings.autonomy.effect.title')}</h3>
          <p className="discreto pequeno">{t('settings.autonomy.effect.hint')}</p>
          <Effect
            camadas={{
              workspace: pol,
              setor: null,
              agente: {
                nome: t('settings.autonomy.effect.agent'),
                politica: { modo: null, regras: [], temporario: null },
                sempreAprovado: [],
              },
            }}
          />
        </section>
      </Recolhivel>
    </>
  )
}
