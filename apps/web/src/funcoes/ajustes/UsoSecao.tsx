import { type BrotoEvent, cost, hasPrice, screenLocale } from '@broto/types'
import { useState } from 'react'
import { api } from '../../cliente/api'
import { vai } from '../../cliente/rota'
import { recarrega, useEstado } from '../../cliente/store'
import { type Chave, useT } from '../../comum/i18n'
import { useCarrega } from '../../ganchos/carga'
import { Broto } from '../../primitivas/Broto'
import { Botao, quando } from '../../primitivas/base'
import { Escolha } from '../../primitivas/Escolha'
import { dinheiro } from '../../primitivas/Gente'
import { Icone } from '../../primitivas/Icone'
import { opcaoAgente } from '../../primitivas/opcoes'
import { AbasDoHistorico } from './AbasDoHistorico'
import { AvatarPessoa } from './Conta'
import { TopoAjustes } from './TopoAjustes'

export function baixaCsv(nome: string, linhas: (string | number)[][]) {
  const txt = linhas
    .map((l) =>
      l.map((v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v))).join(','),
    )
    .join('\n')
  const url = URL.createObjectURL(new Blob([`\ufeff${txt}`], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function useGastoDoMes() {
  const painel = useEstado((e) => e.painel)
  const [gasto, setGasto] = useState<number | null>(null)
  const ws = painel?.workspace
  useCarrega(() => {
    if (!ws) return
    const inicio = new Date()
    inicio.setDate(1)
    const dias = Math.max(1, Math.ceil((Date.now() - inicio.setHours(0, 0, 0, 0)) / 86_400_000))
    api
      .uso(ws.id, dias)
      .then((u) =>
        setGasto(
          u.reduce((s, x) => {
            const a = painel?.agentes.find((y) => y.id === x.agenteId)
            return s + (a ? (cost(a.provedor, a.modelo, x.entrada, x.saida, ws.ajustes.precos) ?? 0) : 0)
          }, 0),
        ),
      )
      .catch(() => {})
  }, [ws, painel?.agentes])
  return gasto
}

export function ResumoDoMes() {
  const { t } = useT()
  const ws = useEstado((e) => e.painel?.workspace)
  const gasto = useGastoDoMes()
  if (!ws || gasto === null) return null
  const teto = ws.ajustes.tetoMensal
  const parte = teto ? Math.min(100, (gasto / teto) * 100) : 0
  return (
    <div className="aj-mes">
      <strong>{t('settings.cap.spent', { valor: dinheiro(gasto) })}</strong>
      <small>{teto ? t('settings.cap.of', { teto: dinheiro(teto) }) : t('settings.cap.none')}</small>
      {teto ? (
        <div className={`barra-uso ${parte >= 90 ? 'quase' : ''}`} aria-hidden="true">
          <span style={{ width: `${parte}%` }} />
        </div>
      ) : (
        <span className="espaco" />
      )}
      <button type="button" className="tm-link" onClick={() => vai(`/w/${ws.id}/ajustes/ia/uso`)}>
        {t('settings.cap.seeUsage')}
      </button>
    </div>
  )
}

export function TetoDoMes() {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const [valor, setValor] = useState(
    painel?.workspace.ajustes.tetoMensal ? String(painel.workspace.ajustes.tetoMensal) : '',
  )
  const ws = painel?.workspace
  const gasto = useGastoDoMes()
  if (!painel || !ws) return null
  const teto = ws.ajustes.tetoMensal
  const pode = painel.cargo !== 'member'
  const n = Number(valor.replace(',', '.'))
  const valido = valor === '' || (Number.isFinite(n) && n > 0)
  const mudou = valor === '' ? teto !== null : n !== teto
  const parte = teto && gasto !== null ? Math.min(100, (gasto / teto) * 100) : 0
  return (
    <section className="cartao teto-mes">
      <div className="linha">
        <span className="item-textos">
          <span className="item-nome">{t('settings.cap.title')}</span>
          <span className="item-sub">
            {gasto === null ? '…' : t('settings.cap.spent', { valor: dinheiro(gasto) })}
            {teto ? t('settings.cap.of', { teto: dinheiro(teto) }) : t('settings.cap.none')}
          </span>
        </span>
        <span className="espaco" />
        <form
          className="linha"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!valido) return
            await api.ajusta(ws.id, { ajustes: { tetoMensal: valor === '' ? null : n } })
            await recarrega()
          }}
        >
          <span className="prefixo-campo">US$</span>
          <input
            inputMode="decimal"
            value={valor}
            disabled={!pode}
            onChange={(e) => setValor(e.target.value)}
            placeholder={t('settings.cap.placeholder')}
            aria-label={t('settings.cap.label')}
            aria-invalid={!valido}
            className="campo-curto"
          />
          {mudou && pode && (
            <Botao pequeno type="submit" disabled={!valido}>
              {t('settings.cap.save')}
            </Botao>
          )}
        </form>
      </div>
      {teto ? (
        <div className={`barra-uso ${parte >= 90 ? 'quase' : ''}`} aria-hidden="true">
          <span style={{ width: `${parte}%` }} />
        </div>
      ) : null}
      <p className="discreto pequeno">{t('settings.cap.hint')}</p>
    </section>
  )
}

export function PrecosProprios() {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const [edita, setEdita] = useState<Record<string, { entrada: string; saida: string }>>({})
  if (!painel) return null
  const ws = painel.workspace
  const precos = ws.ajustes.precos
  const modelos = [
    ...new Set(painel.agentes.filter((a) => !hasPrice(a.provedor, a.modelo)).map((a) => a.modelo)),
  ]
  if (!modelos.length) return null
  const pode = painel.cargo !== 'member'
  return (
    <section className="grupo-ajustes">
      <h3>{t('settings.prices.title')}</h3>
      <div className="lista-ajustes">
        {modelos.map((m) => {
          const atual = precos[m]
          const e = edita[m] ?? {
            entrada: atual ? String(atual.entrada) : '',
            saida: atual ? String(atual.saida) : '',
          }
          const num = (v: string) => Number(v.replace(',', '.'))
          const ok = e.entrada !== '' && e.saida !== '' && num(e.entrada) >= 0 && num(e.saida) >= 0
          return (
            <form
              key={m}
              className="linha-ajuste"
              onSubmit={async (ev) => {
                ev.preventDefault()
                if (!ok) return
                await api.ajusta(ws.id, {
                  ajustes: { precos: { ...precos, [m]: { entrada: num(e.entrada), saida: num(e.saida) } } },
                })
                await recarrega()
                setEdita(({ [m]: _, ...resto }) => resto)
              }}
            >
              <div className="item-textos">
                <span className="item-nome">{m}</span>
                <span className="item-sub">{t('settings.prices.hint')}</span>
              </div>
              <input
                inputMode="decimal"
                className="campo-curto"
                value={e.entrada}
                disabled={!pode}
                placeholder={t('settings.prices.input')}
                aria-label={t('settings.prices.inputLabel', { modelo: m })}
                onChange={(x) => setEdita((d) => ({ ...d, [m]: { ...e, entrada: x.target.value } }))}
              />
              <input
                inputMode="decimal"
                className="campo-curto"
                value={e.saida}
                disabled={!pode}
                placeholder={t('settings.prices.output')}
                aria-label={t('settings.prices.outputLabel', { modelo: m })}
                onChange={(x) => setEdita((d) => ({ ...d, [m]: { ...e, saida: x.target.value } }))}
              />
              {edita[m] && pode && (
                <Botao pequeno type="submit" disabled={!ok}>
                  {t('settings.prices.save')}
                </Botao>
              )}
            </form>
          )
        })}
      </div>
    </section>
  )
}

export const curto = (n: number) =>
  n >= 1_000_000
    ? `${(n / 1_000_000).toLocaleString(screenLocale(), { maximumFractionDigits: 1 })} mi`
    : n >= 1000
      ? `${Math.round(n / 1000)} mil`
      : String(n)

export const rotuloDia = (d?: string) => {
  if (!d) return ''
  const [a, m, dia] = d.split('-').map(Number)
  return new Date(a ?? 0, (m ?? 1) - 1, dia ?? 1)
    .toLocaleDateString(screenLocale(), { day: 'numeric', month: 'short' })
    .replace(' de ', ' ')
    .replace('.', '')
}

const GRUPOS_AUDITORIA: { chave: string; rotulo: Chave; icone: string; prefixos: string[] }[] = [
  { chave: 'tudo', rotulo: 'settings.audit.group.all', icone: 'historico', prefixos: [] },
  {
    chave: 'aprovacoes',
    rotulo: 'settings.audit.group.approvals',
    icone: 'cadeado',
    prefixos: ['aprovacao.'],
  },
  {
    chave: 'agentes',
    rotulo: 'settings.audit.group.agents',
    icone: 'bot',
    prefixos: ['agente.', 'memoria.', 'habilidade.'],
  },
  {
    chave: 'trabalho',
    rotulo: 'settings.audit.group.work',
    icone: 'tarefas',
    prefixos: ['tarefa.', 'rotina.', 'entrega.'],
  },
  {
    chave: 'seguranca',
    rotulo: 'settings.audit.group.security',
    icone: 'escudo',
    prefixos: ['segredo.', 'cofre.', 'pessoa.', 'conexao.', 'maquina.'],
  },
]

const iconeDoEvento = (tipo: string) =>
  GRUPOS_AUDITORIA.find((g) => g.prefixos.some((p) => tipo.startsWith(p)))?.icone ?? 'historico'

export function Auditoria() {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const [eventos, setEventos] = useState<BrotoEvent[]>([])
  const [grupo, setGrupo] = useState('tudo')
  const [periodo, setPeriodo] = useState('30')
  const [ator, setAtor] = useState('')
  useCarrega(() => {
    const desde = periodo === 'tudo' ? undefined : Date.now() - Number(periodo) * 86_400_000
    api
      .auditoria(ws, { ...(desde ? { desde } : {}), ...(ator ? { ator } : {}) })
      .then(setEventos)
      .catch(() => {})
  }, [ws, periodo, ator])
  const g = GRUPOS_AUDITORIA.find((x) => x.chave === grupo)
  const lista = eventos.filter((e) => !g?.prefixos.length || g.prefixos.some((p) => e.tipo.startsWith(p)))
  const autor = (e: BrotoEvent) => {
    if (e.atorTipo === 'agent') {
      const a = painel?.agentes.find((x) => x.id === e.atorId)
      return a ? (
        <Broto cor={a.cor} agenteId={a.id} estado={a.estado} expressao={a.expressao} tamanho={28} />
      ) : (
        <span className="avatar-pessoa pequeno">?</span>
      )
    }
    const m = painel?.membros.find((x) => x.id === e.atorId)
    return m ? <AvatarPessoa nome={m.nome} tamanho={28} /> : <span className="avatar-pessoa pequeno">·</span>
  }
  const nome = (e: BrotoEvent) =>
    e.atorTipo === 'agent'
      ? painel?.agentes.find((a) => a.id === e.atorId)?.nome
      : painel?.membros.find((m) => m.id === e.atorId)?.nome
  return (
    <>
      <TopoAjustes titulo={t('settings.history.title')} texto={t('settings.history.hint')}>
        <Botao
          pequeno
          tipo="fantasma"
          icone="download"
          disabled={!lista.length}
          onClick={() =>
            baixaCsv('auditoria.csv', [
              ['quando', 'quem', 'tipo', 'o_que'],
              ...lista.map((e) => [
                new Date(e.criadoEm).toISOString(),
                nome(e) ?? t('settings.audit.system'),
                e.tipo,
                e.resumo,
              ]),
            ])
          }
        >
          CSV
        </Botao>
      </TopoAjustes>
      <AbasDoHistorico atual="auditoria" />
      <div className="linha filtros-linha margem-baixo">
        <Escolha
          rotulo={t('settings.audit.period')}
          tamanho="p"
          valor={periodo}
          opcoes={[
            { valor: '1', rotulo: t('settings.audit.last24h') },
            { valor: '7', rotulo: t('settings.audit.last7d') },
            { valor: '30', rotulo: t('settings.audit.last30d') },
            { valor: '90', rotulo: t('settings.audit.last90d') },
            { valor: 'tudo', rotulo: t('settings.audit.sinceStart') },
          ]}
          muda={setPeriodo}
        />
        <Escolha
          rotulo={t('settings.audit.who')}
          tamanho="p"
          valor={ator}
          opcoes={[
            { valor: '', rotulo: t('settings.audit.everyone') },
            ...(painel?.membros ?? []).map((m) => ({
              valor: m.id,
              rotulo: m.nome,
              grupo: t('settings.audit.people'),
              marca: <AvatarPessoa nome={m.nome} tamanho={20} />,
            })),
            ...(painel?.agentes ?? []).map((a) => ({ ...opcaoAgente(a), grupo: t('settings.audit.agents') })),
          ]}
          muda={setAtor}
        />
      </div>
      <div className="filtros">
        {GRUPOS_AUDITORIA.map((x) => (
          <button
            key={x.chave}
            type="button"
            className={`pilula ${grupo === x.chave ? 'sel' : ''}`}
            onClick={() => setGrupo(x.chave)}
          >
            {t(x.rotulo)}
          </button>
        ))}
      </div>
      <div className="lista-ajustes">
        {lista.length === 0 && <p className="discreto">{t('settings.audit.empty')}</p>}
        {lista.map((e) => (
          <div key={e.id} className="linha-ajuste linha-auditoria">
            {autor(e)}
            <div className="item-textos">
              <span className="item-nome">{e.resumo}</span>
              <span className="item-sub">
                {nome(e) ?? t('settings.audit.system')} · {quando(e.criadoEm)}
              </span>
            </div>
            <span className="auditoria-tipo" title={e.tipo}>
              <Icone nome={iconeDoEvento(e.tipo)} tamanho={15} />
            </span>
          </div>
        ))}
      </div>
    </>
  )
}
