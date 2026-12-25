import type { Db } from '@broto/db'
import type { Id } from '@broto/types'
import type { Call, Result, Turn } from '../history'

const PREFIX = 'ponte-'

export const fromBridge = (c: Call) => c.id.startsWith(PREFIX)

export const bridgeCallId = (suffix: string) => `${PREFIX}${suffix}`

export function unfinished(db: Db, runId: Id, c: Call, interrupted: string): Result {
  const effect = db.effect(runId, c.id)
  const result = { chamadaId: c.id, nome: c.nome }
  if (effect?.estado === 'done') return { ...result, conteudo: effect.resultado }
  if (effect?.estado === 'failed') return { ...result, conteudo: `Error: ${effect.resultado}`, erro: true }
  return { ...result, conteudo: interrupted, erro: true }
}

export function bridgeRecorder(db: Db, runId: Id, history: Turn[], persist: () => void) {
  let open: { calls: Call[]; results: Result[] } | null = null
  return {
    start(c: Call) {
      if (!open) {
        open = { calls: [], results: [] }
        history.push(
          { papel: 'assistente', texto: '', chamadas: open.calls },
          { papel: 'ferramenta', resultados: open.results },
        )
      }
      const batch = open
      batch.calls.push(c)
      persist()
      return (result: Result) => {
        if (batch !== open) return
        batch.results.push(result)
        persist()
      }
    },
    seal() {
      if (!open) return
      for (const c of open.calls)
        if (!open.results.some((r) => r.chamadaId === c.id))
          open.results.push(unfinished(db, runId, c, INTERRUPTED))
      open = null
    },
    drop() {
      open = null
    },
  }
}

export const INTERRUPTED =
  'This action was interrupted midway. It may have taken effect: check before repeating.'
