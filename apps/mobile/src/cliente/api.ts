import type {
  Agente,
  Aprovacao,
  Conversa,
  Execucao,
  ItemCaixa,
  Mensagem,
  Pessoa,
  Tarefa,
  Workspace,
} from '@broto/tipos'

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
  agentes: Agente[]
  conversas: Conversa[]
  aprovacoes: Aprovacao[]
}

export interface Entrada {
  pessoa: Pessoa
  workspaces: Workspace[]
  sessao: string
}

async function le<T>(r: Response): Promise<T> {
  const corpo = (await r.json().catch(() => null)) as { erro?: string } | null
  if (!r.ok) throw new ErroDaApi(r.status, corpo?.erro ?? `O servidor respondeu ${r.status}.`)
  return corpo as T
}

export async function entraComBilhete(base: string, bilhete: string, aparelho: string): Promise<Entrada> {
  const r = await fetch(`${base}/api/conta/parear-celular/entrar`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ bilhete, app: true, aparelho }),
  }).catch(() => {
    throw new ErroDaApi(
      0,
      `Não alcancei ${new URL(base).host}. Confira se o broto está ligado e se o endereço abre no navegador do celular.`,
    )
  })
  const e = await le<Partial<Entrada>>(r)
  if (!e.sessao || !e.pessoa || !e.workspaces)
    throw new ErroDaApi(500, 'Este broto é antigo demais para o app: atualize o servidor.')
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
    conta: () => pede<{ pessoa: Pessoa | null; workspaces: Workspace[] }>('GET', '/conta'),
    sair: () => pede('POST', '/conta/sair'),
    painel: (ws: string) => pede<Painel>('GET', w(ws)),
    mensagens: (ws: string, conversa: string) =>
      pede<Mensagem[]>('GET', w(ws, `/conversas/${conversa}/mensagens`)),
    envia: (ws: string, conversa: string, texto: string) =>
      pede<Mensagem>('POST', w(ws, `/conversas/${conversa}/mensagens`), { texto, threadId: null }),
    lida: (ws: string, conversa: string) => pede('POST', w(ws, `/conversas/${conversa}/lida`)),
    urlDosAvisos: (ws: string) => `${base}/api${w(ws, '/eventos')}`,
    agente: (ws: string, id: string) =>
      pede<{ agente: Agente; execucoes: Execucao[] }>('GET', w(ws, `/agentes/${id}`)),
    tarefas: (ws: string) => pede<Tarefa[]>('GET', w(ws, '/tarefas')),
    mudaTarefa: (ws: string, id: string, d: Partial<Pick<Tarefa, 'estado' | 'continuar'>>) =>
      pede<Tarefa>('PATCH', w(ws, `/tarefas/${id}`), d),
    comentaTarefa: (ws: string, id: string, texto: string) =>
      pede<Tarefa>('POST', w(ws, `/tarefas/${id}/comentarios`), { texto }),
    comecaTarefa: (ws: string, id: string) => pede<Execucao>('POST', w(ws, `/tarefas/${id}/comecar`)),
    urlDaTela: (ws: string, maquina: string, agente: string) =>
      `${base}/api${w(ws, `/maquinas/${maquina}/tela/${agente}/foto`)}?t=${Date.now()}`,
    registraAparelho: (token: string) => pede('POST', '/push/app', { token }),
    esqueceAparelho: (token: string) => pede('DELETE', '/push/app', { token }),
    caixa: (ws: string) => pede<{ itens: ItemCaixa[]; vistaEm: number }>('GET', w(ws, '/caixa')),
    decide: (
      ws: string,
      id: string,
      decisao: 'aprovada' | 'recusada',
      como: { metodo: 'toque' | 'segurar'; segurouMs?: number },
      versao?: string,
    ) =>
      pede<Aprovacao>('POST', w(ws, `/aprovacoes/${id}`), {
        decisao,
        onde: 'celular',
        ...como,
        ...(versao ? { versao } : {}),
      }),
  }
}

export type Cliente = ReturnType<typeof criaCliente>
