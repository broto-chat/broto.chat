import { DELEGACAO_ABERTA, type Delegacao, type EstadoDelegacao } from '@broto/tipos'
import { useCallback, useState, useSyncExternalStore } from 'react'
import { api } from '../cliente/api'
import { ouveAvisos, useEstado } from '../cliente/store'
import { Broto } from '../primitivas/Broto'
import { type Papel, quando } from '../primitivas/base'
import { Icone } from '../primitivas/Icone'
import { type Chave, useT } from './i18n'

const cache = new Map<string, Delegacao>()
let carregado = ''
const ouvintes = new Set<() => void>()
let ouvindo = false

function liga(ws: string) {
  if (carregado !== ws) {
    carregado = ws
    cache.clear()
    api
      .delegacoes(ws)
      .then((ds) => {
        for (const d of ds) if (!cache.has(d.id)) cache.set(d.id, d)
        for (const f of ouvintes) f()
      })
      .catch(() => {})
  }
  if (ouvindo) return
  ouvindo = true
  ouveAvisos((a) => {
    if (a.tipo !== 'delegacao') return
    cache.set(a.delegacao.id, a.delegacao)
    for (const f of ouvintes) f()
  })
}

export function useDelegacao(id: string) {
  const ws = useEstado((e) => e.ws) as string
  const assina = useCallback(
    (f: () => void) => {
      liga(ws)
      ouvintes.add(f)
      return () => {
        ouvintes.delete(f)
      }
    },
    [ws],
  )
  const ler = () => cache.get(id) ?? null
  return useSyncExternalStore(assina, ler, ler)
}

export const ESTADO_DELEGACAO: Record<EstadoDelegacao, { texto: Chave; papel: Papel }> = {
  enviada: { texto: 'common.delegation.sent', papel: 'agendado' },
  trabalhando: { texto: 'common.delegation.working', papel: 'ao-vivo' },
  precisa_info: { texto: 'common.delegation.needsInfo', papel: 'atencao' },
  concluida: { texto: 'common.delegation.answered', papel: 'pronto' },
  falhou: { texto: 'common.delegation.failed', papel: 'erro' },
  expirou: { texto: 'common.delegation.expired', papel: 'erro' },
  cancelada: { texto: 'common.delegation.canceled', papel: 'neutro' },
}

export function CartaoDelegacao({ delegacaoId }: { delegacaoId: string }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const d = useDelegacao(delegacaoId)
  const [erro, setErro] = useState('')
  if (!d) return null
  const de = agentes.find((a) => a.id === d.deAgenteId)
  const para = agentes.find((a) => a.id === d.paraAgenteId)
  const e = ESTADO_DELEGACAO[d.estado]
  const aberta = DELEGACAO_ABERTA.includes(d.estado)
  return (
    <div className={`cartao-delegacao papel-${e.papel}`}>
      <div className="delegacao-quem">
        {de && <Broto cor={de.cor} agenteId={de.id} expressao={de.expressao} tamanho={18} />}
        <Icone nome="direita" tamanho={12} />
        {para && <Broto cor={para.cor} agenteId={para.id} expressao={para.expressao} tamanho={18} />}
      </div>
      <div className="item-textos">
        <span className="delegacao-titulo">
          {t('common.delegation.asked', { from: de?.nome ?? '?', to: para?.nome ?? '?' })}
          <span className={`delegacao-estado papel-texto-${e.papel}`}>
            {aberta && <span className="ponto-vivo" />}
            {t(e.texto)}
          </span>
        </span>
        <span className="delegacao-pedido">{d.pedido}</span>
        {d.erro && !aberta && <span className="delegacao-erro">{d.erro}</span>}
        {erro && <span className="delegacao-erro">{erro}</span>}
      </div>
      <span className="delegacao-lado discreto pequeno">
        {aberta ? t('common.delegation.due', { when: quando(d.prazoEm) }) : quando(d.atualizadoEm)}
        {d.espera && aberta && <span> · {t('common.delegation.waits', { name: de?.nome ?? '' })}</span>}
      </span>
      {aberta && (
        <button
          type="button"
          className="botao-icone"
          aria-label={t('common.delegation.cancel')}
          title={t('common.delegation.cancel')}
          onClick={() => api.cancelaDelegacao(ws, d.id).catch((x) => setErro((x as Error).message))}
        >
          <Icone nome="x" tamanho={13} />
        </button>
      )}
    </div>
  )
}
