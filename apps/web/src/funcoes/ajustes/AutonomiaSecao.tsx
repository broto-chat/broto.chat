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
import { api } from '../../cliente/api'
import { vai } from '../../cliente/rota'
import { recarrega, useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import {
  camadasDoAgente,
  decideCategoria,
  Efeito,
  EscolheModo,
  Regras,
  Temporario,
} from '../../primitivas/Autonomia'
import { Broto } from '../../primitivas/Broto'
import { Escolha } from '../../primitivas/Escolha'
import { Linha } from '../../primitivas/Linha'
import { Recolhivel } from '../../primitivas/Recolhivel'
import { TopoAjustes } from './TopoAjustes'

export function AutonomiaSecao() {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const [erro, setErro] = useState('')
  const [filtro, setFiltro] = useState('')
  if (!painel) return null
  const ws = painel.workspace
  const pol = ws.ajustes.autonomia
  const pode = painel.permissoes.includes('workspace.ajustes')
  const salva = async (p: Partial<WorkspacePolicy>) => {
    setErro('')
    try {
      await api.ajusta(ws.id, { ajustes: { autonomia: { ...pol, ...p } } })
      await recarrega()
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  const atual = PRESETS.find(
    (p) =>
      p.politica.modo === pol.modo &&
      JSON.stringify([...p.politica.regras].sort((a, b) => a.alvo.localeCompare(b.alvo))) ===
        JSON.stringify([...pol.regras].sort((a, b) => a.alvo.localeCompare(b.alvo))),
  )
  const sensiveis = CATEGORIES.filter((c) => c.sensivel).map((c) => c.id)
  const demais = CATEGORIES.filter((c) => !c.sensivel).map((c) => c.id)
  const foge = (p: AutonomyPolicy) =>
    p.modo !== null || p.regras.length > 0 || Boolean(p.temporario && p.temporario.ate > Date.now())
  const setoresFora = painel.setores.filter((s) => foge(s.autonomia))
  const agentesFora = painel.agentes.filter((a) => !a.arquivado && foge(a.autonomia))
  const resumoDe = (p: AutonomyPolicy) =>
    p.temporario && p.temporario.ate > Date.now()
      ? modeName(p.temporario.modo)
      : p.modo
        ? modeName(p.modo)
        : t('settings.autonomy.strays.rules')
  const agentes = painel.agentes
    .filter((a) => !a.arquivado)
    .filter((a) => !filtro || a.setorId === filtro || (filtro === 'sem' && !a.setorId))

  return (
    <>
      <TopoAjustes titulo={t('settings.autonomy.title')} texto={t('settings.autonomy.hint')} />
      {!pode && <p className="discreto">{t('settings.autonomy.viewOnly')}</p>}
      {erro && (
        <p className="erro-texto" role="alert">
          {erro}
        </p>
      )}
      <section className="grupo-ajustes aj-autonomia">
        <h3>{t('settings.autonomy.mode.title')}</h3>
        <p className="discreto pequeno">{t('settings.autonomy.mode.hint')}</p>
        <EscolheModo valor={pol.modo} desativado={!pode} muda={(m) => m && salva({ modo: m })} />
        <Temporario politica={pol} desativado={!pode} muda={(p) => salva({ temporario: p.temporario })} />
      </section>

      <section className="grupo-ajustes aj-sensiveis">
        <h3>{t('settings.autonomy.always.title')}</h3>
        <p className="discreto pequeno">{t('settings.autonomy.rules.hint')}</p>
        <Regras
          politica={pol}
          categorias={sensiveis}
          desativado={!pode}
          muda={(p) => salva({ regras: p.regras })}
        />
        <Recolhivel titulo={t('settings.autonomy.more', { n: demais.length })}>
          <Regras
            politica={pol}
            categorias={demais}
            desativado={!pode}
            muda={(p) => salva({ regras: p.regras })}
          />
        </Recolhivel>
      </section>

      <section className="grupo-ajustes">
        <h3>{t('settings.autonomy.strays.title')}</h3>
        {setoresFora.length + agentesFora.length === 0 ? (
          <p className="discreto pequeno">{t('settings.autonomy.strays.none')}</p>
        ) : (
          <div className="aj-fora">
            {setoresFora.map((s) => (
              <button key={s.id} type="button" onClick={() => vai(`/w/${ws.id}/equipe/setores`)}>
                <strong>{s.nome}</strong>
                <small>{t('settings.autonomy.strays.department')}</small>
                <span className="pilula">{resumoDe(s.autonomia)}</span>
              </button>
            ))}
            {agentesFora.map((a) => (
              <button key={a.id} type="button" onClick={() => vai(`/w/${ws.id}/a/${a.id}/acesso`)}>
                <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={20} />
                <strong>{a.nome}</strong>
                <small>{a.funcao}</small>
                <span className="pilula">{resumoDe(a.autonomia)}</span>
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
                className={`preset ${atual?.id === p.id ? 'sel' : ''}`}
                disabled={!pode}
                onClick={() => salva({ ...p.politica })}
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
            <Linha titulo={t('settings.autonomy.ceiling.title')} texto={t('settings.autonomy.ceiling.hint')}>
              <Escolha
                rotulo={t('settings.autonomy.ceiling.title')}
                desativado={!pode}
                valor={pol.teto}
                opcoes={MODES.map((m) => ({ valor: m.id, rotulo: m.nome, sub: m.curto }))}
                muda={(v) => salva({ teto: v })}
              />
            </Linha>
            <Linha titulo={t('settings.autonomy.checker.title')} texto={t('settings.autonomy.checker.hint')}>
              <Escolha
                rotulo={t('settings.autonomy.checker.title')}
                desativado={!pode}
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
                muda={(v) => salva({ verificador: v })}
              />
            </Linha>
            <Linha titulo={t('settings.autonomy.expiry.title')} texto={t('settings.autonomy.expiry.hint')}>
              <Escolha
                rotulo={t('settings.autonomy.expiry.label')}
                desativado={!pode}
                valor={pol.expiraEm === null ? 'nunca' : String(pol.expiraEm)}
                opcoes={[
                  { valor: 'nunca', rotulo: t('settings.autonomy.expiry.never') },
                  { valor: '30', rotulo: t('settings.autonomy.expiry.30') },
                  { valor: '120', rotulo: t('settings.autonomy.expiry.120') },
                  { valor: '1440', rotulo: t('settings.autonomy.expiry.1440') },
                  { valor: '4320', rotulo: t('settings.autonomy.expiry.4320') },
                ]}
                muda={(v) => salva({ expiraEm: v === 'nunca' ? null : Number(v) })}
              />
            </Linha>
          </div>
        </section>

        <section className="grupo-ajustes">
          <div className="linha">
            <h3>{t('settings.autonomy.each')}</h3>
            <span className="espaco" />
            <Escolha
              rotulo={t('settings.autonomy.filter')}
              tamanho="p"
              valor={filtro}
              opcoes={[
                { valor: '', rotulo: t('settings.autonomy.filter.all') },
                ...painel.setores.map((s) => ({ valor: s.id, rotulo: s.nome })),
                { valor: 'sem', rotulo: t('settings.autonomy.filter.none') },
              ]}
              muda={setFiltro}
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
              {agentes.map((a) => {
                const cam = camadasDoAgente(a, ws, painel.setores)
                const m = effectiveMode(cam)
                return (
                  <tr key={a.id}>
                    <td>
                      <button
                        type="button"
                        className="link-agente"
                        onClick={() => vai(`/w/${ws.id}/a/${a.id}/acesso`)}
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
                          ? painel.setores.find((s) => s.id === a.setorId)?.nome
                          : t('settings.autonomy.from.workspace')}
                    </td>
                    {CATEGORIES.filter((c) => c.sensivel).map((c) => {
                      const v = decideCategoria(c.id, cam)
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
          {agentes.length === 0 && <p className="discreto">{t('settings.autonomy.noAgents')}</p>}
        </section>

        <section className="grupo-ajustes">
          <h3>{t('settings.autonomy.effect.title')}</h3>
          <p className="discreto pequeno">{t('settings.autonomy.effect.hint')}</p>
          <Efeito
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
