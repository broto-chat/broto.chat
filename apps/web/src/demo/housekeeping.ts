import type { HousekeepingPanel } from '@broto/types'

const HOUR = 60 * 60_000
const GB = 1024 * 1024

let enabled = true

export function exampleHousekeeping(
  method: string,
  body: { ligada?: boolean },
  agents: { id: string }[],
): HousekeepingPanel {
  if (method === 'PUT' && typeof body.ligada === 'boolean') enabled = body.ligada
  const now = Date.now()
  const [a = 'ag-seiva', b = a, c = a] = agents.map((x) => x.id)
  const finding = (
    id: string,
    type: HousekeepingPanel['achados'][number]['tipo'],
    state: HousekeepingPanel['achados'][number]['estado'],
    reason: string,
    until: number | null,
    agentId: string | null,
  ) => ({
    id,
    workspaceId: 'demo',
    tipo: type,
    chave: id,
    tarefaId: null,
    agenteId: agentId,
    pasta: null,
    motivo: reason,
    pergunta: null,
    estado: state,
    decisao: null,
    ate: until,
    criadoEm: now - 30 * HOUR,
    atualizadoEm: now - 2 * HOUR,
  })
  return {
    ligada: enabled,
    zeladorId: c,
    achados: [
      finding(
        'z1',
        'forgotten_task',
        'asked',
        'task #12 has been in review for 4 days and nobody looked at it',
        null,
        b,
      ),
      finding(
        'z2',
        'stalled_task',
        'nudged',
        'task #9 has been in progress for 8 hours with no work running: the last job failed',
        now + 16 * HOUR,
        b,
      ),
      finding('z3', 'brain', 'snoozed', 'the team brain has 2 expired note(s)', now + 9 * 24 * HOUR, null),
    ],
    pastas: [
      {
        agenteId: b,
        maquinaId: null,
        trabalhosKb: 3 * GB,
        pastaKb: 5 * GB,
        compartilhadaKb: 12 * GB,
        livreKb: 80 * GB,
        totalKb: 250 * GB,
        medidoEm: now - HOUR,
      },
      {
        agenteId: a,
        maquinaId: null,
        trabalhosKb: 0,
        pastaKb: 300 * 1024,
        compartilhadaKb: 12 * GB,
        livreKb: 80 * GB,
        totalKb: 250 * GB,
        medidoEm: now - HOUR,
      },
    ],
    feitos: [
      {
        em: now - 3 * HOUR,
        resumo: 'Housekeeping cleaned 4 work copies and 6 branches already on the remote',
      },
      { em: now - 27 * HOUR, resumo: 'Housekeeping cleaned 1 unused clone (2.4 GB)' },
    ],
  }
}
