import { quandoGithub, type Rotina } from '@broto/tipos'
import { proxima, valida } from '@broto/tipos/cron'
import { agente, comDescricao, criaRotina } from '../criadores'
import { agora, avisa, ErroPedido, execucoes, rotinas, ws } from '../estado'
import { disparaRotina, exige, type Pedido, type Resposta } from '../servidor'

const semSegredo = (r: Rotina): Rotina => ({ ...r, token: null })

export function rotas(p: Pedido): Resposta | undefined {
  const [, , r2, r3, r4] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'rotinas': {
      if (!r3) {
        if (m === 'POST') {
          const webhook = b.gatilho === 'webhook'
          if (b.gatilho === 'github') {
            let q = ''
            try {
              q = quandoGithub(String(b.evento ?? ''), String(b.repo ?? ''))
            } catch (x) {
              throw new ErroPedido(400, `GitHub routine: ${(x as Error).message}.`)
            }
            exige(agente(String(b.agenteId)), 'Agent not found.')
            const r = criaRotina({
              agenteId: String(b.agenteId),
              nome: String(b.nome ?? 'Routine'),
              quando: q,
              gatilho: 'github',
              proximaEm: null,
              instrucao: String(b.instrucao ?? ''),
              conversaId: null,
            })
            avisa({ tipo: 'rotina', rotina: r })
            return [201, comDescricao(r)]
          }
          const quando = webhook ? 'webhook' : String(b.quando ?? '').trim()
          if (!webhook && valida(quando) !== null)
            throw new ErroPedido(400, 'invalid cron expression: use 5 fields, like 0 9 * * 1-5')
          exige(agente(String(b.agenteId)), 'Agent not found.')
          const r = criaRotina({
            agenteId: String(b.agenteId),
            nome: String(b.nome ?? 'Routine'),
            quando,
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
          avisa({ tipo: 'rotina', rotina: semSegredo(r) })
          return [201, { ...comDescricao(semSegredo(r)), url }]
        }
        return [200, rotinas.map((x) => comDescricao(semSegredo(x)))]
      }
      const r = exige(rotinas.find((x) => x.id === r3))
      if (r4 === 'execucoes') return [200, execucoes.filter((e) => e.rotinaId === r.id).slice(0, 30)]
      if (r4 === 'nova-url') {
        if (r.gatilho !== 'webhook') throw new ErroPedido(400, 'Only webhook routines have an address.')
        const token = Array.from(crypto.getRandomValues(new Uint8Array(18)), (x) =>
          (x % 36).toString(36),
        ).join('')
        return [200, { ...comDescricao(semSegredo(r)), url: `http://localhost:3000/api/trigger/${token}` }]
      }
      if (r4 === 'rodar') {
        disparaRotina(r, true)
        return [200, { ok: true }]
      }
      if (m === 'DELETE') {
        rotinas.splice(rotinas.indexOf(r), 1)
        return [200, { ok: true }]
      }
      if (m === 'PATCH') {
        if (b.quando !== undefined && valida(String(b.quando)) !== null)
          throw new ErroPedido(400, 'invalid cron expression')
        Object.assign(r, b)
        if ((b.quando || b.ativa) && r.quando !== 'uma vez' && r.gatilho === 'agenda')
          r.proximaEm = proxima(r.quando, agora(), ws.ajustes.fuso)
        if (b.ativa === false) r.proximaEm = r.quando === 'uma vez' ? r.proximaEm : null
        avisa({ tipo: 'rotina', rotina: semSegredo(r) })
        return [200, comDescricao(semSegredo(r))]
      }
      break
    }
  }
  return undefined
}
