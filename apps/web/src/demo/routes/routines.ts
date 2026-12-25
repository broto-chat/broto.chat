import { githubWhen, type Routine } from '@broto/types'
import { next, validate } from '@broto/types/cron'
import { agent, createRoutine, withDescription } from '../criadores'
import { ensure, fireRoutine, type RequestRecord, type ResponseRecord } from '../server'
import { notify, now, RequestError, routines, runs, ws } from '../state'

const withoutSecret = (r: Routine): Routine => ({ ...r, token: null })

export function routinesRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [, , r2, r3, r4] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'watchers':
      return m === 'GET' ? [200, []] : undefined
    case 'rotinas': {
      if (!r3) {
        if (m === 'POST') {
          const webhook = b.gatilho === 'webhook'
          if (b.gatilho === 'github') {
            let q = ''
            try {
              q = githubWhen(String(b.evento ?? ''), String(b.repo ?? ''))
            } catch (x) {
              throw new RequestError(400, `GitHub routine: ${(x as Error).message}.`)
            }
            ensure(agent(String(b.agenteId)), 'Agent not found.')
            const r = createRoutine({
              agenteId: String(b.agenteId),
              nome: String(b.nome ?? 'Routine'),
              quando: q,
              gatilho: 'github',
              proximaEm: null,
              instrucao: String(b.instrucao ?? ''),
              conversaId: null,
            })
            notify({ tipo: 'rotina', rotina: r })
            return [201, withDescription(r)]
          }
          const when = webhook ? 'webhook' : String(b.quando ?? '').trim()
          if (!webhook && validate(when) !== null)
            throw new RequestError(400, 'invalid cron expression: use 5 fields, like 0 9 * * 1-5')
          ensure(agent(String(b.agenteId)), 'Agent not found.')
          const r = createRoutine({
            agenteId: String(b.agenteId),
            nome: String(b.nome ?? 'Routine'),
            quando: when,
            ...(webhook
              ? {
                  gatilho: 'webhook' as const,
                  proximaEm: null,
                  token: Array.from(crypto.getRandomValues(new Uint8Array(18)), (x) =>
                    (x % 36).toString(36),
                  ).join(''),
                }
              : {}),
            instrucao: String(b.instrucao ?? ''),
            conversaId: (b.conversaId as string | null) ?? null,
          })
          const url = r.token ? `http://localhost:3000/api/trigger/${r.token}` : null
          notify({ tipo: 'rotina', rotina: withoutSecret(r) })
          return [201, { ...withDescription(withoutSecret(r)), url }]
        }
        return [200, routines.map((x) => withDescription(withoutSecret(x)))]
      }
      const r = ensure(routines.find((x) => x.id === r3))
      if (r4 === 'execucoes') return [200, runs.filter((e) => e.rotinaId === r.id).slice(0, 30)]
      if (r4 === 'nova-url') {
        if (r.gatilho !== 'webhook') throw new RequestError(400, 'Only webhook routines have an address.')
        const token = Array.from(crypto.getRandomValues(new Uint8Array(18)), (x) =>
          (x % 36).toString(36),
        ).join('')
        return [
          200,
          { ...withDescription(withoutSecret(r)), url: `http://localhost:3000/api/trigger/${token}` },
        ]
      }
      if (r4 === 'trust') {
        r.trustedSource = !!b.trusted
        notify({ tipo: 'rotina', rotina: withoutSecret(r) })
        return [200, withDescription(withoutSecret(r))]
      }
      if (r4 === 'rodar') {
        fireRoutine(r, true)
        return [200, { ok: true }]
      }
      if (m === 'DELETE') {
        routines.splice(routines.indexOf(r), 1)
        return [200, { ok: true }]
      }
      if (m === 'PATCH') {
        if (b.quando !== undefined && validate(String(b.quando)) !== null)
          throw new RequestError(400, 'invalid cron expression')
        if (b.instrucao !== undefined && b.instrucao !== r.instrucao) r.trustedSource = false
        Object.assign(r, b)
        if ((b.quando || b.ativa) && r.quando !== 'once' && r.gatilho === 'schedule')
          r.proximaEm = next(r.quando, now(), ws.ajustes.fuso)
        if (b.ativa === false) r.proximaEm = r.quando === 'once' ? r.proximaEm : null
        notify({ tipo: 'rotina', rotina: withoutSecret(r) })
        return [200, withDescription(withoutSecret(r))]
      }
      break
    }
  }
  return undefined
}
