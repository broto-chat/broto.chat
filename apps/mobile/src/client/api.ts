import type {
  Agent,
  Approval,
  Conversation,
  InboxItem,
  Message,
  Person,
  Run,
  Task,
  Workspace,
} from '@broto/types'
import { translate } from '@broto/types'

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export interface Panel {
  workspace: Workspace
  agentes: Agent[]
  conversas: Conversation[]
  aprovacoes: Approval[]
}

export interface SignInResult {
  pessoa: Person
  workspaces: Workspace[]
  sessao: string
}

async function read<T>(r: Response): Promise<T> {
  const body = (await r.json().catch(() => null)) as { erro?: string } | null
  if (!r.ok) throw new ApiError(r.status, body?.erro ?? translate('api.status', { status: r.status }))
  return body as T
}

export async function enterWithTicket(base: string, ticket: string, device: string): Promise<SignInResult> {
  const r = await fetch(`${base}/api/account/pair-phone/sign-in`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ bilhete: ticket, app: true, aparelho: device }),
  }).catch(() => {
    throw new ApiError(0, translate('api.unreachable', { host: new URL(base).host }))
  })
  const e = await read<Partial<SignInResult>>(r)
  if (!e.sessao || !e.pessoa || !e.workspaces) throw new ApiError(500, translate('api.tooOld'))
  return e as SignInResult
}

export function createClient(base: string, session: string, onExit: () => void) {
  const request = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    const r = await fetch(`${base}/api${path}`, {
      method: method,
      headers: {
        authorization: `Bearer ${session}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    if (r.status === 401) onExit()
    return read<T>(r)
  }
  const w = (ws: string, rest = '') => `/w/${ws}${rest}`
  return {
    base,
    sessao: session,
    conta: () => request<{ pessoa: Person | null; workspaces: Workspace[] }>('GET', '/account'),
    sair: () => request('POST', '/account/sign-out'),
    painel: (ws: string) => request<Panel>('GET', w(ws)),
    mensagens: (ws: string, conversation: string) =>
      request<Message[]>('GET', w(ws, `/conversations/${conversation}/messages`)),
    envia: (ws: string, conversation: string, text: string) =>
      request<Message>('POST', w(ws, `/conversations/${conversation}/messages`), {
        texto: text,
        threadId: null,
      }),
    lida: (ws: string, conversation: string) => request('POST', w(ws, `/conversations/${conversation}/read`)),
    urlDosAvisos: (ws: string) => `${base}/api${w(ws, '/events')}`,
    agente: (ws: string, id: string) =>
      request<{ agente: Agent; execucoes: Run[] }>('GET', w(ws, `/agents/${id}`)),
    tarefas: (ws: string) => request<Task[]>('GET', w(ws, '/tasks')),
    mudaTarefa: (ws: string, id: string, d: Partial<Pick<Task, 'estado' | 'continuar'>>) =>
      request<Task>('PATCH', w(ws, `/tasks/${id}`), d),
    comentaTarefa: (ws: string, id: string, text: string) =>
      request<Task>('POST', w(ws, `/tasks/${id}/comments`), { texto: text }),
    comecaTarefa: (ws: string, id: string) => request<Run>('POST', w(ws, `/tasks/${id}/start`)),
    urlDaTela: (ws: string, machine: string, agent: string) =>
      `${base}/api${w(ws, `/machines/${machine}/screen/${agent}/photo`)}?t=${Date.now()}`,
    registraAparelho: (token: string) => request('POST', '/push/app', { token }),
    esqueceAparelho: (token: string) => request('DELETE', '/push/app', { token }),
    caixa: (ws: string) => request<{ itens: InboxItem[]; vistaEm: number }>('GET', w(ws, '/inbox')),
    decide: (
      ws: string,
      id: string,
      decision: 'approved' | 'declined',
      how: { metodo: 'tap' | 'hold'; segurouMs?: number },
      version?: string,
    ) =>
      request<Approval>('POST', w(ws, `/approvals/${id}`), {
        decisao: decision,
        onde: 'phone',
        ...how,
        ...(version ? { versao: version } : {}),
      }),
  }
}

export type Client = ReturnType<typeof createClient>
