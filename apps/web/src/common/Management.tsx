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
import { api } from '../client/api'
import { useAppState } from '../client/store'
import { useLoad } from '../hooks/load'
import { useNotices } from '../hooks/notices'
import { Broto } from '../primitives/Broto'
import { Button, Label, when } from '../primitives/base'
import { Icon } from '../primitives/Icon'
import { currentLanguage, type Key, t, useT } from './i18n'
import { useUndoableAgent } from './undoableAgent'
import { useUndoableRoutine } from './undoableRoutine'

const decided = new Map<string, Proposal>()

function useProposal(id: string) {
  const ws = useAppState((e) => e.ws) as string
  const openItem = useAppState((e) => e.painel?.propostas?.find((p) => p.id === id))
  const [other, setOther] = useState<Proposal | undefined>(decided.get(id))
  useLoad(() => {
    if (openItem || other) return
    api
      .propostas(ws)
      .then((ps) => {
        for (const p of ps) decided.set(p.id, p)
        setOther(decided.get(id))
      })
      .catch(() => {})
  }, [ws, id, openItem, other])
  useNotices((a) => {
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
  const p = useAppState((e) => e.painel)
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
  const ws = useAppState((e) => e.ws) as string
  const agents = useAppState((e) => e.painel?.agentes) ?? []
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
        <Label papel={STATE[p.estado].papel}>{t(STATE[p.estado].texto)}</Label>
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
                <Icon nome={aberto ? 'baixo' : 'direita'} tamanho={12} />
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
          <Button
            pequeno
            tipo="principal"
            icone="ok"
            disabled={busy}
            onClick={() => decide(api.aplicaProposta)}
          >
            {p.itens.length > 1
              ? t('common.governance.applyAll', { n: p.itens.length })
              : t('common.governance.apply')}
          </Button>
          <Button pequeno tipo="fantasma" disabled={busy} onClick={() => decide(api.recusaProposta)}>
            {t('common.governance.refuse')}
          </Button>
        </div>
      ) : (
        p.decididaEm && (
          <p className="discreto pequeno">{t('common.governance.decided', { when: when(p.decididaEm) })}</p>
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
  const ws = useAppState((e) => e.ws) as string
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const mayUndoRoutine = useUndoableRoutine(Boolean(parte.rotinaId))
  const mayUndoAgent = useUndoableAgent()
  if (!parte.mudancaId) return null
  if (parte.rotinaId && !mayUndoRoutine(parte.rotinaId)) return null
  if (parte.createdAgentId && !mayUndoAgent(parte.createdAgentId)) return null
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
        <Icon nome="desfazer" tamanho={12} /> {t('common.governance.undo')}
      </button>
      {error && <span className="erro-texto pequeno">{error}</span>}
    </span>
  )
}

export function changeSummary(m: ManagementChange) {
  return resumoGeral(m).replace(/^./, (x) => x.toUpperCase())
}
