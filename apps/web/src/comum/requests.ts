import type { InboxItem } from '@broto/types'

export type RequestsRequestRecord = 'aprovacao' | 'proposta' | 'pergunta' | 'revisao' | 'falha'

const REQUEST_ORDER: readonly RequestsRequestRecord[] = [
  'aprovacao',
  'pergunta',
  'proposta',
  'revisao',
  'falha',
]

export function requestsByAgent(
  items: readonly InboxItem[] | undefined,
  approvals: readonly { agenteId: string }[],
): Map<string, RequestsRequestRecord> {
  const requests = new Map<string, RequestsRequestRecord>()
  const mark = (agent: string, type: RequestsRequestRecord) => {
    const before = requests.get(agent)
    if (!before || REQUEST_ORDER.indexOf(type) < REQUEST_ORDER.indexOf(before)) requests.set(agent, type)
  }
  for (const a of approvals) mark(a.agenteId, 'aprovacao')
  for (const i of items ?? [])
    if (i.pendente && i.agenteId && (REQUEST_ORDER as readonly string[]).includes(i.tipo))
      mark(i.agenteId, i.tipo as RequestsRequestRecord)
  return requests
}
