import {
  describeItem,
  FIELD_NAME,
  type ManagementChange,
  type ManagementItem,
  type Part,
  type Proposal,
  readableValue,
  changeSummary as resumoGeral,
} from '@broto/tipos'
import { useState } from 'react'
import { api } from '../cliente/api'
import { useEstado } from '../cliente/store'
import { useAvisos } from '../ganchos/avisos'
import { useCarrega } from '../ganchos/carga'
import { Broto } from '../primitivas/Broto'
import { Botao, Etiqueta, quando } from '../primitivas/base'
import { Icone } from '../primitivas/Icone'
import { type Chave, idiomaAtual, t, useT } from './i18n'

const decididas = new Map<string, Proposal>()

function usaProposta(id: string) {
  const ws = useEstado((e) => e.ws) as string
  const aberta = useEstado((e) => e.painel?.propostas?.find((p) => p.id === id))
  const [outra, setOutra] = useState<Proposal | undefined>(decididas.get(id))
  useCarrega(() => {
    if (aberta || outra) return
    api
      .propostas(ws)
      .then((ps) => {
        for (const p of ps) decididas.set(p.id, p)
        setOutra(decididas.get(id))
      })
      .catch(() => {})
  }, [ws, id, aberta, outra])
  useAvisos((a) => {
    if (a.tipo === 'proposta' && a.proposta.id === id) {
      decididas.set(id, a.proposta)
      setOutra(a.proposta)
    }
  })
  return aberta ?? outra
}

type Nomeia = (id: string) => string

function detalhes(item: ManagementItem, nomeDe: Nomeia) {
  if (!('dados' in item)) return []
  if (item.tipo === 'criar_rotina')
    return [
      t('common.governance.when', { value: item.dados.quando }),
      t('common.governance.does', { value: readableValue(item.dados.instrucao) }),
    ]
  const legivel = (k: string, v: unknown) => {
    if (Array.isArray(v) && ['cargos', 'setores', 'agentes'].includes(k))
      return v.map((x) => nomeDe(String(x))).join(', ') || '—'
    if (k === 'agentes' && v === null) return t('common.governance.allAgents')
    if (['setorId', 'responsavelId', 'substitutoId', 'maquinaId'].includes(k) && typeof v === 'string')
      return nomeDe(v)
    if (k === 'expiraEm' && typeof v === 'number') return new Date(v).toLocaleDateString(idiomaAtual())
    if (k === 'permissoes' && Array.isArray(v)) return v.join(', ') || t('common.governance.none')
    return readableValue(v)
  }
  return Object.entries(item.dados)
    .filter(([k]) => !(item.tipo.startsWith('criar_') && k === 'nome'))
    .map(([k, v]) => `${FIELD_NAME[k] ?? k}: ${legivel(k, v)}`)
}

function usaNomeia(): Nomeia {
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

const ESTADO: Record<Proposal['estado'], { texto: Chave; papel: 'atencao' | 'pronto' | 'neutro' | 'erro' }> =
  {
    open: { texto: 'common.governance.open', papel: 'atencao' },
    applied: { texto: 'common.governance.applied', papel: 'pronto' },
    declined: { texto: 'common.governance.refused', papel: 'neutro' },
    failed: { texto: 'common.governance.failed', papel: 'erro' },
  }

export function CartaoProposta({ id }: { id: string }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const p = usaProposta(id)
  const nomeia = usaNomeia()
  const [abertos, setAbertos] = useState<Set<number>>(new Set())
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  if (!p) return <div className="cartao-proposta discreto pequeno">{t('common.governance.notFound')}</div>
  const nome = (aid: string) => agentes.find((a) => a.id === aid)?.nome ?? t('common.governance.agent')
  const autor = agentes.find((a) => a.id === p.agenteId)
  const decide = async (fn: typeof api.aplicaProposta) => {
    setOcupado(true)
    setErro('')
    try {
      const x = await fn(ws, p.id)
      decididas.set(x.id, x)
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }
  return (
    <section className="cartao-proposta" aria-label={t('common.governance.proposal', { title: p.titulo })}>
      <header className="linha">
        {autor && <Broto cor={autor.cor} agenteId={autor.id} expressao={autor.expressao} tamanho={18} />}
        <strong className="proposta-titulo">{p.titulo}</strong>
        <span className="espaco" />
        <Etiqueta papel={ESTADO[p.estado].papel}>{t(ESTADO[p.estado].texto)}</Etiqueta>
      </header>
      {p.porque && <p className="proposta-porque">{p.porque}</p>}
      <ol className="proposta-itens">
        {p.itens.map((item, i) => {
          const linhas = detalhes(item, nomeia)
          const aberto = abertos.has(i)
          return (
            <li key={`${item.tipo}-${i}`}>
              <button
                type="button"
                className="proposta-item"
                aria-expanded={aberto}
                onClick={() =>
                  setAbertos((s) => {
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
              {aberto && linhas.length > 0 && (
                <ul className="proposta-detalhes">
                  {linhas.map((l) => (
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
      {erro && <p className="erro-texto pequeno">{erro}</p>}
      {p.estado === 'open' ? (
        <div className="linha proposta-acoes">
          <Botao
            pequeno
            tipo="principal"
            icone="ok"
            disabled={ocupado}
            onClick={() => decide(api.aplicaProposta)}
          >
            {p.itens.length > 1
              ? t('common.governance.applyAll', { n: p.itens.length })
              : t('common.governance.apply')}
          </Botao>
          <Botao pequeno tipo="fantasma" disabled={ocupado} onClick={() => decide(api.recusaProposta)}>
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

export function DesfazerMudanca({
  parte,
  aoDesfazer,
}: {
  parte: Extract<Part, { tipo: 'change' }>
  aoDesfazer: () => void
}) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  if (!parte.mudancaId) return null
  return (
    <span className="mudanca-acoes">
      <button
        type="button"
        className="link-botao pequeno"
        disabled={ocupado}
        onClick={async () => {
          setOcupado(true)
          setErro('')
          try {
            await api.desfazMudanca(ws, parte.mudancaId as string)
            aoDesfazer()
          } catch (e) {
            setErro((e as Error).message)
          } finally {
            setOcupado(false)
          }
        }}
      >
        <Icone nome="desfazer" tamanho={12} /> {t('common.governance.undo')}
      </button>
      {erro && <span className="erro-texto pequeno">{erro}</span>}
    </span>
  )
}

export function resumoDaMudanca(m: ManagementChange) {
  return resumoGeral(m).replace(/^./, (x) => x.toUpperCase())
}
