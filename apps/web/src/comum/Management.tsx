import {
  describeItem,
  FIELD_NAME,
  type ManagementChange,
  type ManagementItem,
  type Part,
  type Proposal,
  readableValue,
  changeSummary as resumoGeral,
} from '@broto/types'
import { useState } from 'react'
import { api } from '../cliente/api'
import { useEstado } from '../cliente/store'
import { useAvisos } from '../ganchos/avisos'
import { useCarrega } from '../ganchos/carga'
import { Broto } from '../primitivas/Broto'
import { Botao, Etiqueta, quando } from '../primitivas/base'
import { Icone } from '../primitivas/Icone'
import { currentLanguage, type Key, t, useT } from './i18n'

const decided = new Map<string, Proposal>()

function useProposal(id: string) {
  const ws = useEstado((e) => e.ws) as string
  const openItem = useEstado((e) => e.painel?.propostas?.find((p) => p.id === id))
  const [other, setOther] = useState<Proposal | undefined>(decided.get(id))
  useCarrega(() => {
    if (openItem || other) return
    api
      .propostas(ws)
      .then((ps) => {
        for (const p of ps) decided.set(p.id, p)
        setOther(decided.get(id))
      })
      .catch(() => {})
  }, [ws, id, openItem, other])
  useAvisos((a) => {
    if (a.tipo === 'proposta' && a.proposta.id === id) {
      decided.set(id, a.proposta)
      setOther(a.proposta)
    }
  })
  return openItem ?? other
}

type Name = (id: string) => string

function details(item: ManagementItem, nameOf: Name) {
  if (!('dados' in item)) return []
  if (item.tipo === 'criar_rotina')
    return [
      t('common.governance.when', { value: item.dados.quando }),
      t('common.governance.does', { value: readableValue(item.dados.instrucao) }),
    ]
  const readable = (k: string, v: unknown) => {
    if (Array.isArray(v) && ['cargos', 'setores', 'agentes'].includes(k))
      return v.map((x) => nameOf(String(x))).join(', ') || '—'
    if (k === 'agentes' && v === null) return t('common.governance.allAgents')
    if (['setorId', 'responsavelId', 'substitutoId', 'maquinaId'].includes(k) && typeof v === 'string')
      return nameOf(v)
    if (k === 'expiraEm' && typeof v === 'number') return new Date(v).toLocaleDateString(currentLanguage())
    if (k === 'permissoes' && Array.isArray(v)) return v.join(', ') || t('common.governance.none')
    return readableValue(v)
  }
  return Object.entries(item.dados)
    .filter(([k]) => !(item.tipo.startsWith('criar_') && k === 'nome'))
    .map(([k, v]) => `${FIELD_NAME[k] ?? k}: ${readable(k, v)}`)
}

function useName(): Name {
  const p = useEstado((e) => e.painel)
  return (id) =>
    [
      ...(p?.agentes ?? []),
      ...(p?.membros ?? []),
      ...(p?.setores ?? []),
      ...(p?.cargosTime ?? []),
      ...(p?.maquinas ?? []),
      ...(p?.conexoes ?? []),
    ].find((x) => x.id === id)?.nome ?? id
}

const STATE: Record<Proposal['estado'], { texto: Key; papel: 'atencao' | 'pronto' | 'neutro' | 'erro' }> = {
  open: { texto: 'common.governance.open', papel: 'atencao' },
  applied: { texto: 'common.governance.applied', papel: 'pronto' },
  declined: { texto: 'common.governance.refused', papel: 'neutro' },
  failed: { texto: 'common.governance.failed', papel: 'erro' },
}

export function ProposalCard({ id }: { id: string }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agents = useEstado((e) => e.painel?.agentes) ?? []
  const p = useProposal(id)
  const nomeia = useName()
  const [abertos, setOpen] = useState<Set<number>>(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!p) return <div className="cartao-proposta discreto pequeno">{t('common.governance.notFound')}</div>
  const nome = (aid: string) => agents.find((a) => a.id === aid)?.nome ?? t('common.governance.agent')
  const author = agents.find((a) => a.id === p.agenteId)
  const decide = async (fn: typeof api.aplicaProposta) => {
    setBusy(true)
    setError('')
    try {
      const x = await fn(ws, p.id)
      decided.set(x.id, x)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="cartao-proposta" aria-label={t('common.governance.proposal', { title: p.titulo })}>
      <header className="linha">
        {author && <Broto cor={author.cor} agenteId={author.id} expressao={author.expressao} tamanho={18} />}
        <strong className="proposta-titulo">{p.titulo}</strong>
        <span className="espaco" />
        <Etiqueta papel={STATE[p.estado].papel}>{t(STATE[p.estado].texto)}</Etiqueta>
      </header>
      {p.porque && <p className="proposta-porque">{p.porque}</p>}
      <ol className="proposta-itens">
        {p.itens.map((item, i) => {
          const lines = details(item, nomeia)
          const aberto = abertos.has(i)
          return (
            <li key={`${item.tipo}-${i}`}>
              <button
                type="button"
                className="proposta-item"
                aria-expanded={aberto}
                onClick={() =>
                  setOpen((s) => {
                    const n = new Set(s)
                    if (n.has(i)) n.delete(i)
                    else n.add(i)
                    return n
                  })
                }
              >
                <Icone nome={aberto ? 'baixo' : 'direita'} tamanho={12} />
                <span>{describeItem(item, nome)}</span>
              </button>
              {aberto && lines.length > 0 && (
                <ul className="proposta-detalhes">
                  {lines.map((l) => (
                    <li key={l}>
                      <code>{l}</code>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )
        })}
      </ol>
      {error && <p className="erro-texto pequeno">{error}</p>}
      {p.estado === 'open' ? (
        <div className="linha proposta-acoes">
          <Botao
            pequeno
            tipo="principal"
            icone="ok"
            disabled={busy}
            onClick={() => decide(api.aplicaProposta)}
          >
            {p.itens.length > 1
              ? t('common.governance.applyAll', { n: p.itens.length })
              : t('common.governance.apply')}
          </Botao>
          <Botao pequeno tipo="fantasma" disabled={busy} onClick={() => decide(api.recusaProposta)}>
            {t('common.governance.refuse')}
          </Botao>
        </div>
      ) : (
        p.decididaEm && (
          <p className="discreto pequeno">{t('common.governance.decided', { when: quando(p.decididaEm) })}</p>
        )
      )}
    </section>
  )
}

export function UndoChange({
  parte,
  aoDesfazer,
}: {
  parte: Extract<Part, { tipo: 'change' }>
  aoDesfazer: () => void
}) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  if (!parte.mudancaId) return null
  return (
    <span className="mudanca-acoes">
      <button
        type="button"
        className="link-botao pequeno"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          setError('')
          try {
            await api.desfazMudanca(ws, parte.mudancaId as string)
            aoDesfazer()
          } catch (e) {
            setError((e as Error).message)
          } finally {
            setBusy(false)
          }
        }}
      >
        <Icone nome="desfazer" tamanho={12} /> {t('common.governance.undo')}
      </button>
      {error && <span className="erro-texto pequeno">{error}</span>}
    </span>
  )
}

export function changeSummary(m: ManagementChange) {
  return resumoGeral(m).replace(/^./, (x) => x.toUpperCase())
}
