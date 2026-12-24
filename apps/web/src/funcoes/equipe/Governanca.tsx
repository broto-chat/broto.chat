import { DEFAULT_LIMITS, limitOf, type PersonLimits, screenLocale } from '@broto/types'
import { useCallback, useMemo, useState } from 'react'
import { api, type TeamUsage } from '../../cliente/api'
import { go } from '../../cliente/route'
import { reload, useEstado } from '../../cliente/store'
import { type Key, useT } from '../../comum/i18n'
import { useLoad } from '../../ganchos/load'
import { useNotices } from '../../ganchos/notices'
import { useAfter } from '../../ganchos/time'
import { useWhenChange } from '../../ganchos/whenChange'
import { Broto } from '../../primitivas/Broto'
import { Button, duration, Interruptor, Segmented } from '../../primitivas/base'
import { Choice, Numero } from '../../primitivas/Choice'
import { Icon } from '../../primitivas/Icon'
import { noticesNotify, notifyError } from '../../primitivas/Notices'
import { AvatarPerson, DepartmentMark, dinheiro, ROLE_NAME, rolesOf } from '../../primitivas/People'
import { BarraUso } from './ListaPessoas'

type Faixa = 'perto' | 'no' | 'sem'

export function Governanca() {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const [aba, setAba] = useState<'uso' | 'limites'>('uso')
  if (!painel) return null
  return (
    <section className="governanca">
      <div className="governanca-barra">
        <p className="discreto">
          {t('team.gov.intro')}{' '}
          {painel.permissoes.includes('custos.ver') && (
            <button type="button" className="link-botao" onClick={() => go(`/w/${ws}/ajustes/ia/uso`)}>
              {t('team.gov.usageLink')} <Icon nome="direita" tamanho={12} />
            </button>
          )}
        </p>
        <span className="espaco" />
        <Segmented
          rotulo={t('team.gov.tabsLabel')}
          valor={aba}
          muda={setAba}
          opcoes={[
            { valor: 'uso', texto: t('team.gov.tabUsage') },
            { valor: 'limites', texto: t('team.gov.tabLimits') },
          ]}
        />
      </div>
      {aba === 'uso' ? <UsoPorPessoa irLimites={() => setAba('limites')} /> : <Limites />}
    </section>
  )
}

const nivel = (g: number, l: number | null): Faixa | 'ok' =>
  l === null ? 'ok' : g >= l ? 'no' : g >= l * 0.8 ? 'perto' : 'ok'

function UsoPorPessoa({ irLimites }: { irLimites: () => void }) {
  const { t, plural } = useT()
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const [dias, setDias] = useState('0')
  const [cargo, setCargo] = useState('')
  const [agente, setAgente] = useState('')
  const [faixa, setFaixa] = useState<Faixa | null>(null)
  const [uso, setUso] = useState<TeamUsage | null>(null)
  const [ordem, setOrdem] = useState<'gasto' | 'pedidos' | 'nome'>('gasto')

  const carrega = useCallback(
    () => api.usoEquipe(ws, Number(dias)).then(setUso).catch(notifyError),
    [ws, dias],
  )
  useLoad(carrega, [carrega])
  const [mudou, setMudou] = useState(0)
  useNotices((a) => {
    if (a.tipo === 'execucao' || a.tipo === 'membros') setMudou((n) => n + 1)
  })
  useAfter(carrega, mudou ? 800 : null, [mudou])

  const linhas = useMemo(() => {
    if (!uso || !painel) return []
    return uso.pessoas
      .map((u) => ({ u, m: painel.membros.find((m) => m.id === u.pessoaId) }))
      .filter((x) => !!x.m)
      .filter(({ m }) => !cargo || m?.cargo === cargo || m?.cargos.includes(cargo))
      .filter(
        ({ u }) => !agente || u.agentes.some((a) => a.agenteId === agente) || u.cuidaDe.includes(agente),
      )
      .filter(
        ({ u }) => !faixa || (faixa === 'sem' ? u.pedidos === 0 : nivel(u.gastoMes, u.limite) === faixa),
      )
      .sort((a, b) =>
        ordem === 'nome'
          ? (a.m?.nome ?? '').localeCompare(b.m?.nome ?? '')
          : ordem === 'pedidos'
            ? b.u.pedidos - a.u.pedidos
            : b.u.gasto - a.u.gasto,
      )
  }, [uso, painel, cargo, agente, faixa, ordem])

  if (!painel) return null
  if (!uso) return <p className="discreto carregando-equipe">{t('team.usage.loading')}</p>

  const conta = (f: Faixa) =>
    uso.pessoas.filter((u) => (f === 'sem' ? u.pedidos === 0 : nivel(u.gastoMes, u.limite) === f)).length
  const total = uso.pessoas.reduce((s, u) => s + u.gasto, 0)
  const mes = new Date().toLocaleDateString(screenLocale(), { month: 'long' })
  const periodo =
    dias === '0' ? mes.charAt(0).toUpperCase() + mes.slice(1) : t('team.usage.lastDays', { n: dias })
  const nome = (id: string | null) =>
    painel.membros.find((m) => m.id === id)?.nome ?? t('team.usage.fallbackName')
  const temLimite = uso.pessoas.some((u) => u.limite !== null)

  const exporta = () => {
    const cab = [
      t('team.usage.csv.person'),
      t('team.usage.csv.email'),
      t('team.usage.csv.roles'),
      t('team.usage.csv.requests'),
      t('team.usage.csv.spend'),
      t('team.usage.csv.monthSpend'),
      t('team.usage.csv.limit'),
      t('team.usage.csv.looksAfter'),
      t('team.usage.csv.created'),
    ]
    const corpo = linhas.map(({ u, m }) => [
      m?.nome ?? '',
      m?.email ?? '',
      m ? rolesOf(m, painel.cargosTime) : '',
      u.pedidos,
      u.gasto.toFixed(4),
      u.gastoMes.toFixed(4),
      u.limite ?? '',
      u.cuidaDe.map((id) => painel.agentes.find((a) => a.id === id)?.nome).join(', '),
      u.criou,
    ])
    const csv = [cab, ...corpo]
      .map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n')
    const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' }))
    const el = document.createElement('a')
    el.href = url
    el.download = `${t('team.usage.csv.fileName')}-${new Date().toISOString().slice(0, 10)}.csv`
    el.click()
    URL.revokeObjectURL(url)
  }

  return (
    <>
      <header className="uso-topo">
        <div>
          <h2>
            {t('team.usage.title')}
            {!uso.todos && <span className="etiqueta papel-neutro">{t('team.usage.justYours')}</span>}
          </h2>
          <p className="discreto pequeno">
            {periodo} · {plural('team.count.people', uso.pessoas.length)} ·{' '}
            {t('team.usage.ofAi', { money: dinheiro(total) })}
          </p>
        </div>
        <span className="espaco" />
        {uso.todos && (
          <Button icone="download" pequeno onClick={exporta}>
            {t('team.usage.exportCsv')}
          </Button>
        )}
      </header>

      <div className="uso-filtros">
        <Choice
          rotulo={t('team.usage.period')}
          tamanho="p"
          valor={dias}
          muda={setDias}
          opcoes={[
            { valor: '0', rotulo: t('team.usage.thisMonth') },
            { valor: '7', rotulo: t('team.usage.lastDays', { n: 7 }) },
            { valor: '30', rotulo: t('team.usage.lastDays', { n: 30 }) },
            { valor: '90', rotulo: t('team.usage.lastDays', { n: 90 }) },
          ]}
        />
        {uso.todos && (
          <>
            <Choice
              rotulo={t('team.usage.role')}
              tamanho="p"
              valor={cargo}
              muda={setCargo}
              opcoes={[
                { valor: '', rotulo: t('team.usage.roleAll') },
                { valor: 'owner', rotulo: t('team.usage.owners') },
                { valor: 'admin', rotulo: t('team.usage.admins') },
                { valor: 'member', rotulo: t('team.usage.members') },
                ...painel.cargosTime.map((c) => ({
                  valor: c.id,
                  rotulo: c.nome,
                  marca: <DepartmentMark setor={c} />,
                })),
              ]}
            />
            <Choice
              rotulo={t('team.requests.agentLabel')}
              tamanho="p"
              valor={agente}
              muda={setAgente}
              opcoes={[
                { valor: '', rotulo: t('team.usage.agentAll') },
                ...painel.agentes.map((a) => ({
                  valor: a.id,
                  rotulo: a.nome,
                  marca: <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={16} />,
                })),
              ]}
            />
            {(
              [
                ['perto', 'team.usage.nearLimit'],
                ['no', 'team.usage.atLimit'],
                ['sem', 'team.usage.noUsage'],
              ] as [Faixa, Key][]
            ).map(([f, rotulo]) => (
              <button
                key={f}
                type="button"
                aria-pressed={faixa === f}
                className={`pilula pilula-${f} ${faixa === f ? 'sel' : ''}`}
                onClick={() => setFaixa((x) => (x === f ? null : f))}
              >
                {t(rotulo)} <span className="pilula-n">{conta(f)}</span>
              </button>
            ))}
          </>
        )}
      </div>

      {!temLimite && painel.permissoes.includes('workspace.ajustes') && (
        <button type="button" className="dica-faixa" onClick={irLimites}>
          <Icon nome="ajuda" tamanho={14} /> {t('team.usage.setLimit')}{' '}
          <strong>{t('team.gov.tabLimits')}</strong>
        </button>
      )}

      {uso.agora.length > 0 && (
        <section className="uso-agora" aria-label={t('team.usage.runningNow')}>
          <h3>
            <span className="ponto-estado ponto-ao-vivo" /> {t('team.usage.now')}{' '}
            <span className="discreto">{uso.agora.length}</span>
          </h3>
          <ul>
            {uso.agora.slice(0, 6).map((x) => {
              const a = painel.agentes.find((y) => y.id === x.agenteId)
              return (
                <li key={x.id}>
                  <button
                    type="button"
                    onClick={() => x.conversaId && go(`/w/${ws}/c/${x.conversaId}`)}
                    disabled={!x.conversaId}
                  >
                    {a && (
                      <Broto
                        cor={a.cor}
                        agenteId={a.id}
                        expressao={a.expressao}
                        estado={a.estado}
                        tamanho={18}
                      />
                    )}
                    <strong>
                      {x.pessoaId === eu ? t('team.map.you') : nome(x.pessoaId)} → {a?.nome ?? '?'}
                    </strong>
                    <span className="uso-agora-titulo">{x.titulo}</span>
                    <span className="discreto pequeno">
                      {x.estado === 'waiting'
                        ? t('team.usage.waitingOk')
                        : x.estado === 'queued'
                          ? t('team.usage.queued')
                          : t('team.usage.since', { time: duration(x.desde) })}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <div className="tabela-equipe tabela-uso">
        <div className="te-cabeca">
          <button type="button" className="te-ordena" onClick={() => setOrdem('nome')}>
            {t('team.people.col.person')} {ordem === 'nome' && <Icon nome="baixo" tamanho={11} />}
          </button>
          <span className="te-so-largo">{t('team.usage.now')}</span>
          <button type="button" className="te-ordena" onClick={() => setOrdem('pedidos')}>
            {t('team.usage.col.requests')} {ordem === 'pedidos' && <Icon nome="baixo" tamanho={11} />}
          </button>
          <span className="te-so-largo">{t('team.usage.col.mostUsed')}</span>
          <button type="button" className="te-ordena" onClick={() => setOrdem('gasto')}>
            {dias === '0' ? t('team.usage.col.monthUsage') : t('team.usage.col.periodUsage')}{' '}
            {ordem === 'gasto' && <Icon nome="baixo" tamanho={11} />}
          </button>
          <span className="te-so-largo">{t('team.people.col.looksAfter')}</span>
          <span className="te-so-largo">{t('team.usage.col.created')}</span>
        </div>
        {linhas.length === 0 && <p className="te-vazio">{t('team.usage.nobody')}</p>}
        {linhas.map(({ u, m }) => {
          if (!m) return null
          const rodando = uso.agora.find((x) => x.pessoaId === m.id && x.estado === 'running')
          const ag = rodando ? painel.agentes.find((a) => a.id === rodando.agenteId) : null
          return (
            <div key={m.id} className="te-linha">
              <span className="te-agente">
                <AvatarPerson nome={m.nome} tamanho={28} voce={m.id === eu} />
                <span className="te-nomes">
                  <strong>{m.id === eu ? t('team.org.youSuffix', { name: m.nome }) : m.nome}</strong>
                  <span className="discreto pequeno">{rolesOf(m, painel.cargosTime)}</span>
                </span>
              </span>
              <span className="te-so-largo te-agora-texto">
                {ag ? (
                  <>
                    {t('team.usage.with')} <strong>{ag.nome}</strong>
                  </>
                ) : (
                  <span className="discreto">—</span>
                )}
              </span>
              <span className="te-num">{u.pedidos.toLocaleString(screenLocale())}</span>
              <span className="te-brotos te-so-largo">
                {u.agentes.length ? (
                  <span
                    className="pilha-brotos"
                    data-dica={u.agentes
                      .map(
                        (x) =>
                          `${painel.agentes.find((a) => a.id === x.agenteId)?.nome ?? '?'}: ${x.pedidos}`,
                      )
                      .join(' · ')}
                  >
                    {u.agentes.slice(0, 4).map((x) => {
                      const a = painel.agentes.find((y) => y.id === x.agenteId)
                      return a ? (
                        <Broto key={a.id} cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={22} />
                      ) : null
                    })}
                  </span>
                ) : (
                  <span className="discreto">—</span>
                )}
              </span>
              <span>
                <BarraUso
                  gasto={dias === '0' ? u.gastoMes : u.gasto}
                  limite={dias === '0' ? u.limite : null}
                />
              </span>
              <span className="te-brotos te-so-largo">
                {u.cuidaDe.length ? (
                  <span
                    className="pilha-brotos"
                    data-dica={u.cuidaDe
                      .map((id) => painel.agentes.find((a) => a.id === id)?.nome)
                      .join(', ')}
                  >
                    {u.cuidaDe.slice(0, 4).map((id) => {
                      const a = painel.agentes.find((y) => y.id === id)
                      return a ? (
                        <Broto key={a.id} cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={22} />
                      ) : null
                    })}
                    {u.cuidaDe.length > 4 && <span className="chip-mais">+{u.cuidaDe.length - 4}</span>}
                  </span>
                ) : (
                  <span className="discreto">—</span>
                )}
              </span>
              <span className="te-num te-so-largo">{u.criou}</span>
            </div>
          )
        })}
      </div>
    </>
  )
}

const opcoesLimite = (valor: number | null | undefined) =>
  valor === undefined ? 'padrao' : valor === null ? 'livre' : 'valor'

function Limites() {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const salvo = painel?.workspace.ajustes.limites ?? DEFAULT_LIMITS
  const [l, setL] = useState<PersonLimits>(salvo)
  const [salvando, setSalvando] = useState(false)
  useWhenChange([salvo], () => setL(salvo))
  if (!painel) return null
  const pode = painel.permissoes.includes('workspace.ajustes')
  const mudou = JSON.stringify(l) !== JSON.stringify(salvo)
  const meu = painel.meuUso

  if (!pode)
    return (
      <div className="cartao limites-leitura">
        <h2>{t('team.limits.yourLimit')}</h2>
        <BarraUso gasto={meu.gasto} limite={meu.limite} />
        <p className="discreto pequeno">
          {meu.limite === null
            ? t('team.limits.none')
            : t('team.limits.explain', {
                origin:
                  meu.origem === 'pessoa'
                    ? t('team.limits.fromPerson')
                    : meu.origem === 'cargo'
                      ? t('team.limits.fromRole')
                      : t('team.limits.fromDefault'),
                effect: meu.noLimite === 'parar' ? t('team.limits.effectStop') : t('team.limits.effectWarn'),
              })}{' '}
          {t('team.limits.askAdmin')}
        </p>
      </div>
    )

  const salva = async () => {
    setSalvando(true)
    const antes = salvo
    try {
      await api.ajusta(ws, { ajustes: { limites: l } })
      await reload()
      noticesNotify(t('team.limits.saved'), {
        desfazer: async () => {
          await api.ajusta(ws, { ajustes: { limites: antes } })
          await reload()
        },
      })
    } catch (e) {
      notifyError(e)
    } finally {
      setSalvando(false)
    }
  }

  const cargos = [
    { id: 'admin', nome: t('team.limits.roleAdmin'), cor: 'bleu' },
    { id: 'member', nome: t('team.limits.roleMember'), cor: 'vert' },
    ...painel.cargosTime,
  ]
  const comPessoa = Object.keys(l.porPessoa)
  const semExcecao = painel.membros.filter((m) => m.cargo !== 'owner' && !comPessoa.includes(m.id))

  return (
    <div className="limites">
      <header className="uso-topo">
        <div>
          <h2>{t('team.limits.title')}</h2>
          <p className="discreto pequeno">{t('team.limits.hint')}</p>
        </div>
      </header>
      <div className="cartao limites-cartao">
        <LinhaLimite
          titulo={t('team.limits.default')}
          dica={t('team.limits.defaultHint')}
          valor={l.padrao}
          podeHerdar={false}
          muda={(v) => setL({ ...l, padrao: v ?? null })}
        />
        <div className="limite-linha">
          <span className="limite-titulo">
            {t('team.limits.atLimit')}
            <span className="discreto pequeno">{t('team.limits.atLimitHint')}</span>
          </span>
          <Choice
            rotulo={t('team.limits.atLimit')}
            tamanho="p"
            valor={l.noLimite}
            muda={(v) => setL({ ...l, noLimite: v })}
            opcoes={[
              {
                valor: 'parar',
                rotulo: t('team.limits.stop'),
                sub: t('team.limits.stopSub'),
              },
              { valor: 'avisar', rotulo: t('team.limits.warn'), sub: t('team.limits.warnSub') },
            ]}
          />
        </div>
        <div className="limite-linha">
          <span className="limite-titulo">
            {t('team.limits.warn80')}
            <span className="discreto pequeno">{t('team.limits.warn80Hint')}</span>
          </span>
          <Interruptor
            rotulo={t('team.limits.warn80')}
            ligado={l.aviso80}
            muda={(v) => setL({ ...l, aviso80: v })}
          />
        </div>

        <p className="limite-grupo">{t('team.limits.byRole')}</p>
        <p className="discreto pequeno limite-nota">{t('team.limits.byRoleHint')}</p>
        {cargos.map((c) => (
          <LinhaLimite
            key={c.id}
            titulo={c.nome}
            marca={<DepartmentMark setor={c} />}
            valor={c.id in l.porCargo ? l.porCargo[c.id] : undefined}
            podeHerdar
            muda={(v) => {
              const porCargo = { ...l.porCargo }
              if (v === undefined) delete porCargo[c.id]
              else porCargo[c.id] = v
              setL({ ...l, porCargo })
            }}
          />
        ))}

        <p className="limite-grupo">{t('team.limits.byPerson')}</p>
        {comPessoa.length === 0 && (
          <p className="discreto pequeno limite-nota">{t('team.limits.noPersonal')}</p>
        )}
        {comPessoa.map((id) => {
          const m = painel.membros.find((x) => x.id === id)
          if (!m) return null
          return (
            <LinhaLimite
              key={id}
              titulo={m.id === eu ? t('team.org.youSuffix', { name: m.nome }) : m.nome}
              marca={<AvatarPerson nome={m.nome} tamanho={18} />}
              valor={l.porPessoa[id]}
              podeHerdar
              textoHerdar={t('team.limits.removeException')}
              muda={(v) => {
                const porPessoa = { ...l.porPessoa }
                if (v === undefined) delete porPessoa[id]
                else porPessoa[id] = v
                setL({ ...l, porPessoa })
              }}
            />
          )
        })}
        {semExcecao.length > 0 && (
          <div className="limite-linha">
            <Choice
              rotulo={t('team.limits.addException')}
              tamanho="p"
              valor=""
              vazio={t('team.limits.addException')}
              muda={(id) => {
                const m = painel.membros.find((x) => x.id === id)
                if (!m) return
                setL({ ...l, porPessoa: { ...l.porPessoa, [id]: limitOf(m, l).valor ?? 50 } })
              }}
              opcoes={semExcecao.map((m) => ({
                valor: m.id,
                rotulo: m.nome,
                sub: ROLE_NAME[m.cargo],
                marca: <AvatarPerson nome={m.nome} tamanho={18} />,
              }))}
            />
          </div>
        )}
        <footer className="limites-rodape">
          {mudou && <span className="discreto pequeno">{t('team.limits.unsaved')}</span>}
          <span className="espaco" />
          {mudou && (
            <button type="button" className="botao botao-fantasma botao-p" onClick={() => setL(salvo)}>
              {t('team.limits.discard')}
            </button>
          )}
          <Button tipo="principal" pequeno disabled={!mudou || salvando} onClick={salva}>
            {salvando ? t('team.common.saving') : t('team.common.save')}
          </Button>
        </footer>
      </div>
    </div>
  )
}

function LinhaLimite({
  titulo,
  dica,
  marca,
  valor,
  podeHerdar,
  textoHerdar,
  muda,
}: {
  titulo: string
  dica?: string
  marca?: React.ReactNode
  valor: number | null | undefined
  podeHerdar: boolean
  textoHerdar?: string
  muda: (v: number | null | undefined) => void
}) {
  const { t } = useT()
  const modo = opcoesLimite(valor)
  return (
    <div className="limite-linha">
      <span className="limite-titulo">
        <span className="limite-nome">
          {marca}
          {titulo}
        </span>
        {dica && <span className="discreto pequeno">{dica}</span>}
      </span>
      <span className="limite-controles">
        {modo === 'valor' && (
          <span className="limite-valor">
            <span className="discreto">{t('team.limits.currency')}</span>
            <Numero
              rotulo={t('team.limits.rowLabel', { title: titulo })}
              valor={valor ?? 0}
              min={1}
              max={1_000_000}
              passo={5}
              muda={(v) => muda(v)}
            />
            <span className="discreto pequeno">{t('team.limits.perMonth')}</span>
          </span>
        )}
        <Choice
          rotulo={t('team.limits.rowChoice', { title: titulo })}
          tamanho="p"
          valor={modo}
          muda={(m) => muda(m === 'padrao' ? undefined : m === 'livre' ? null : (valor ?? 50))}
          opcoes={[
            ...(podeHerdar ? [{ valor: 'padrao', rotulo: textoHerdar ?? t('team.limits.useDefault') }] : []),
            { valor: 'livre', rotulo: t('team.limits.noLimit') },
            { valor: 'valor', rotulo: t('team.limits.limitIn') },
          ]}
        />
      </span>
    </div>
  )
}
