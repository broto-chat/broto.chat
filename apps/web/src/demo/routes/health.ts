import type { InboxHealthServer } from '@broto/types'
import type { RequestRecord, ResponseRecord } from '../server'
import { machines, now } from '../state'

export function healthRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [, , r2, r3] = p.partes
  if (r2 !== 'servidor' || r3 !== 'saude' || p.metodo !== 'GET') return undefined
  const health: InboxHealthServer = {
    geradoEm: now(),
    estado: 'ok',
    linhas: [
      {
        id: 'disco',
        titulo: 'Disk space',
        detalhe: '78.8 GB free of 120.0 GB',
        estado: 'ok',
        uso: 41.2 / 120,
        acao: null,
      },
      { id: 'https', titulo: 'HTTPS', detalhe: 'On', estado: 'ok', acao: null },
      {
        id: 'copia',
        titulo: 'Last backup',
        detalhe: 'broto-backups, 0 day(s) ago',
        estado: 'ok',
        acao: null,
      },
      ...machines.map((m) => ({
        id: `maquina:${m.id}` as const,
        titulo: m.nome,
        detalhe: m.estado === 'connected' ? 'Connected' : 'Disconnected',
        estado: m.estado === 'connected' ? ('ok' as const) : ('atencao' as const),
        acao: null,
      })),
    ],
  }
  return [200, health]
}
