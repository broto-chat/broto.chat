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

export class ErroDaApi extends Error {
  constructor(
    readonly status: number,
    mensagem: string,
  ) {
    super(mensagem)
  }
}

export interface Painel {
  workspace: Workspace
  agentes: Agent[]
  conversas: Conversation[]
  aprovacoes: Approval[]
}

export interface Entrada {
  pessoa: Person
  workspaces: Workspace[]
  sessao: string
}

async function le<T>(r: Response): Promise<T> {
  const corpo = (await r.json().catch(() => null)) as { erro?: string } | null
  if (!r.ok) throw new ErroDaApi(r.status, corpo?.erro ?? translate('api.status', { status: r.status }))
  return corpo as T
}

export async function entraComBilhete(base: string, bilhete: string, aparelho: string): Promise<Entrada> {
  const r = await fetch(`${base}/api/account/pair-phone/sign-in`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ bilhete, app: true, aparelho }),
  }).catch(() => {
    throw new ErroDaApi(0, translate('api.unreachable', { host: new URL(base).host }))
  })
  const e = await le<Partial<Entrada>>(r)
  if (!e.sessao || !e.pessoa || !e.workspaces) throw new ErroDaApi(500, translate('api.tooOld'))
  return e as Entrada
}

export function criaCliente(base: string, sessao: string, aoSair: () => void) {
  const pede = async <T>(metodo: string, caminho: string, corpo?: unknown): Promise<T> => {
    const r = await fetch(`${base}/api${caminho}`, {
      method: metodo,
      headers: {
        authorization: `Bearer ${sessao}`,
        ...(corpo === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
    })
    if (r.status === 401) aoSair()
    return le<T>(r)
  }
  const w = (ws: string, resto = '') => `/w/${ws}${resto}`
  return {
    base,
    sessao,
    conta: () => pede<{ pessoa: Person | null; workspaces: Workspace[] }>('GET', '/account'),
    sair: () => pede('POST', '/account/sign-out'),
    painel: (ws: string) => pede<Painel>('GET', w(ws)),
    mensagens: (ws: string, conversa: string) =>
      pede<Message[]>('GET', w(ws, `/conversations/${conversa}/messages`)),
    envia: (ws: string, conversa: string, texto: string) =>
      pede<Message>('POST', w(ws, `/conversations/${conversa}/messages`), { texto, threadId: null }),
    lida: (ws: string, conversa: string) => pede('POST', w(ws, `/conversations/${conversa}/read`)),
    urlDosAvisos: (ws: string) => `${base}/api${w(ws, '/events')}`,
    agente: (ws: string, id: string) =>
      pede<{ agente: Agent; execucoes: Run[] }>('GET', w(ws, `/agents/${id}`)),
    tarefas: (ws: string) => pede<Task[]>('GET', w(ws, '/tasks')),
    mudaTarefa: (ws: string, id: string, d: Partial<Pick<Task, 'estado' | 'continuar'>>) =>
      pede<Task>('PATCH', w(ws, `/tasks/${id}`), d),
    comentaTarefa: (ws: string, id: string, texto: string) =>
      pede<Task>('POST', w(ws, `/tasks/${id}/comments`), { texto }),
    comecaTarefa: (ws: string, id: string) => pede<Run>('POST', w(ws, `/tasks/${id}/start`)),
    urlDaTela: (ws: string, maquina: string, agente: string) =>
      `${base}/api${w(ws, `/machines/${maquina}/screen/${agente}/photo`)}?t=${Date.now()}`,
    registraAparelho: (token: string) => pede('POST', '/push/app', { token }),
    esqueceAparelho: (token: string) => pede('DELETE', '/push/app', { token }),
    caixa: (ws: string) => pede<{ itens: InboxItem[]; vistaEm: number }>('GET', w(ws, '/inbox')),
    decide: (
      ws: string,
      id: string,
      decisao: 'approved' | 'declined',
      como: { metodo: 'tap' | 'hold'; segurouMs?: number },
      versao?: string,
    ) =>
      pede<Approval>('POST', w(ws, `/approvals/${id}`), {
        decisao,
        onde: 'phone',
        ...como,
        ...(versao ? { versao } : {}),
      }),
  }
}

export type Cliente = ReturnType<typeof criaCliente>
