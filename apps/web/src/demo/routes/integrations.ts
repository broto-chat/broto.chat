import { ensure, type RequestRecord, type ResponseRecord } from '../server'
import { now, ws } from '../state'

const demoIntegrations: import('@broto/types').Integration[] = [
  {
    id: 'int-1',
    workspaceId: 'w-demo',
    nome: 'Support bot',
    descricao: '',
    canais: [],
    prefixo: 'brti_k3Qx',
    criadoPor: null,
    criadoEm: Date.now() - 3 * 86_400_000,
    usadaEm: Date.now() - 40 * 60_000,
    revogadaEm: null,
  },
]

export function integrationsRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [, , r2, r3] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'integracoes': {
      if (!r3) {
        if (m === 'POST') {
          const i = {
            id: `int-${demoIntegrations.length + 1}`,
            workspaceId: ws.id,
            nome: String(b.nome ?? 'App'),
            descricao: '',
            canais: (b.canais as string[]) ?? [],
            prefixo: 'brti_demo',
            criadoPor: null,
            criadoEm: now(),
            usadaEm: null,
            revogadaEm: null,
          }
          demoIntegrations.push(i)
          return [
            201,
            { integracao: i, token: 'brti_demo_so_de_exemplo', endereco: `${location.origin}/api/v1` },
          ]
        }
        return [200, demoIntegrations]
      }
      const i = ensure(demoIntegrations.find((x) => x.id === r3))
      if (m === 'DELETE') demoIntegrations.splice(demoIntegrations.indexOf(i), 1)
      if (m === 'PATCH') Object.assign(i, b)
      return [200, i]
    }
  }
  return undefined
}
