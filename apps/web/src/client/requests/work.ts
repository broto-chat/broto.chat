import type {
  AiAccount,
  Approval,
  Delegation,
  Delivery,
  Integration,
  Routine,
  Run,
  StoppedWatcher,
  Task,
} from '@broto/types'
import { type GithubAppState, pede, type RoutineDetail, w } from '../api'

export const apiWork = {
  execucoes: (ws: string, states?: string) =>
    pede<Run[]>('GET', w(ws, `/runs${states ? `?estados=${states}` : ''}`)),
  para: (ws: string, id: string) => pede<Run>('POST', w(ws, `/runs/${id}/stop`)),
  pedeDeNovo: (ws: string, id: string) => pede<Run>('POST', w(ws, `/runs/${id}/again`)),
  delegacoes: (ws: string, openItems = false) =>
    pede<Delegation[]>('GET', w(ws, `/delegations${openItems ? '?abertas=1' : ''}`)),
  cancelaDelegacao: (ws: string, id: string) => pede<Delegation>('POST', w(ws, `/delegations/${id}/cancel`)),
  aprovacoes: (ws: string, state?: string) =>
    pede<Approval[]>('GET', w(ws, `/approvals${state ? `?estado=${state}` : ''}`)),
  responde: (ws: string, id: string, response: string, version?: string) =>
    pede<Approval>('POST', w(ws, `/approvals/${id}`), {
      decisao: 'approved',
      resposta: response,
      ...(version ? { versao: version } : {}),
    }),
  decide: (
    ws: string,
    id: string,
    decision: 'approved' | 'declined',
    always = false,
    how?: { metodo: 'tap' | 'hold' | 'hold_keyboard'; segurouMs?: number },
    version?: string,
    work = false,
  ) =>
    pede<Approval>('POST', w(ws, `/approvals/${id}`), {
      decisao: decision,
      sempre: always,
      ...(work ? { trabalho: work } : {}),
      ...(how ?? {}),
      ...(version ? { versao: version } : {}),
    }),
  guardaSegredo: (ws: string, id: string, value: string, user?: string, version?: string) =>
    pede<Approval>('POST', w(ws, `/approvals/${id}`), {
      decisao: 'approved',
      valor: value,
      ...(user ? { usuario: user } : {}),
      ...(version ? { versao: version } : {}),
    }),

  tarefas: (ws: string) => pede<Task[]>('GET', w(ws, '/tasks')),
  criaTarefa: (
    ws: string,
    d: {
      titulo: string
      descricao?: string
      agenteId?: string | null
      prazo?: number | null
      prioridade?: Task['prioridade']
    },
  ) => pede<Task>('POST', w(ws, '/tasks'), d),
  comentaTarefa: (ws: string, id: string, text: string) =>
    pede<Task>('POST', w(ws, `/tasks/${id}/comments`), { texto: text }),
  arquivaFeitas: (ws: string) => pede('POST', w(ws, '/tasks/archive-done')),
  mudaTarefa: (ws: string, id: string, d: Partial<Task>) => pede<Task>('PATCH', w(ws, `/tasks/${id}`), d),
  apagaTarefa: (ws: string, id: string) => pede('DELETE', w(ws, `/tasks/${id}`)),
  comecaTarefa: (ws: string, id: string) => pede<Run>('POST', w(ws, `/tasks/${id}/start`)),

  rotinas: (ws: string) => pede<RoutineDetail[]>('GET', w(ws, '/routines')),
  criaRotina: (
    ws: string,
    d: {
      agenteId: string
      nome: string
      quando?: string
      gatilho?: 'schedule' | 'webhook' | 'github'
      evento?: string
      repo?: string
      instrucao: string
      conversaId?: string | null
    },
  ) => pede<RoutineDetail & { url?: string | null }>('POST', w(ws, '/routines'), d),
  novaUrlRotina: (ws: string, id: string) =>
    pede<RoutineDetail & { url: string }>('POST', w(ws, `/routines/${id}/new-url`)),
  mudaRotina: (ws: string, id: string, d: Partial<Routine>) =>
    pede<RoutineDetail>('PATCH', w(ws, `/routines/${id}`), d),
  trustRoutine: (ws: string, id: string, trusted: boolean) =>
    pede<RoutineDetail>('POST', w(ws, `/routines/${id}/trust`), { trusted }),
  rodaRotina: (ws: string, id: string) => pede('POST', w(ws, `/routines/${id}/run`)),
  execucoesDaRotina: (ws: string, id: string) => pede<Run[]>('GET', w(ws, `/routines/${id}/runs`)),
  apagaRotina: (ws: string, id: string) => pede('DELETE', w(ws, `/routines/${id}`)),

  stoppedWatchers: (ws: string) => pede<StoppedWatcher[]>('GET', w(ws, '/watchers/stopped')),
  resumeWatcher: (ws: string, id: string) =>
    pede<{ url: string | null }>('POST', w(ws, `/watchers/${id}/resume`)),
  dismissWatcher: (ws: string, id: string) => pede('DELETE', w(ws, `/watchers/${id}`)),

  entregas: (ws: string) => pede<Delivery[]>('GET', w(ws, '/deliveries')),
  urlEntrega: (ws: string, id: string) => `/api${w(ws, `/deliveries/${id}/file`)}`,
  textoEntrega: (ws: string, id: string) =>
    fetch(`/api${w(ws, `/deliveries/${id}/file`)}`, { credentials: 'same-origin' }).then((r) => {
      if (!r.ok) throw new Error(r.statusText)
      return r.text()
    }),

  modelosLocais: (ws: string) =>
    pede<import('../responses').LocalModelResult>('GET', w(ws, '/ai-accounts/local')),
  testaModeloLocal: (ws: string, base: string, model: string) =>
    pede<{ capacidade: import('../responses').LocalCapacity }>('POST', w(ws, '/ai-accounts/local/test'), {
      base,
      modelo: model,
    }).then((r) => r.capacidade),
  demoStatus: (ws: string) =>
    pede<{ pending: import('@broto/types').DemoPending | null }>('GET', w(ws, '/ai-accounts/demo')),
  demoModel: (ws: string, id: string, model?: string) =>
    pede<import('@broto/types').LeaveDemoResult>(
      'POST',
      w(ws, `/ai-accounts/${id}/use`),
      model ? { modelo: model } : {},
    ),
  contasIa: (ws: string) => pede<AiAccount[]>('GET', w(ws, '/ai-accounts')),
  usoContasIa: (ws: string) =>
    pede<import('@broto/types').AiAccountUsage[]>('GET', w(ws, '/ai-accounts/usage')),
  mudaContaIa: (
    ws: string,
    id: string,
    d: { apelido?: string; email?: string; plano?: string; estado?: 'active' | 'disabled' },
  ) => pede<AiAccount>('PATCH', w(ws, `/ai-accounts/${id}`), d),
  removeContaIa: (ws: string, id: string) =>
    pede<{ ok: true; voltaAte: number }>('DELETE', w(ws, `/ai-accounts/${id}`)),
  restauraContaIa: (ws: string, id: string) => pede<AiAccount>('POST', w(ws, `/ai-accounts/${id}/restore`)),
  criaContaIa: (
    ws: string,
    d: {
      provedor: 'anthropic' | 'openai' | 'ollama'
      apelido: string
      credencial?: string
      enderecoBase?: string
      runtime?: 'ollama' | 'lmstudio' | 'outro'
      modelo?: string
    },
  ) => pede<AiAccount>('POST', w(ws, '/ai-accounts'), d),
  reordenaContasIa: (ws: string, ids: string[]) =>
    pede<unknown>('PATCH', w(ws, '/ai-accounts/reorder'), { ids }),
  entraClaude: (ws: string, accountId?: string) =>
    pede<{ id: string; url: string; estado: string }>(
      'POST',
      w(ws, '/ai-accounts/claude/sign-in'),
      accountId ? { contaId: accountId } : {},
    ),
  codigoClaude: (ws: string, input: string, code: string, nickname?: string) =>
    pede<AiAccount>('POST', w(ws, `/ai-accounts/claude/logins/${input}/code`), {
      codigo: code,
      ...(nickname ? { apelido: nickname } : {}),
    }),
  cancelaEntradaClaude: (ws: string, input: string) =>
    pede<unknown>('DELETE', w(ws, `/ai-accounts/claude/logins/${input}`)),

  githubApp: (ws: string) => pede<GithubAppState>('GET', w(ws, '/github-app')),
  githubManifest: (ws: string, organization?: string) =>
    pede<{ acao: string; manifest: unknown }>(
      'POST',
      w(ws, '/github-app/manifest'),
      organization ? { organizacao: organization } : {},
    ),
  githubInstalar: (ws: string) => pede<{ acao: string }>('POST', w(ws, '/github-app/install')),
  githubTestar: (ws: string) => pede<{ repositorios: string[] }>('POST', w(ws, '/github-app/test')),
  githubDesconecta: (ws: string) => pede<unknown>('DELETE', w(ws, '/github-app')),
  integracoes: (ws: string) => pede<Integration[]>('GET', w(ws, '/integrations')),
  criaIntegracao: (ws: string, d: { nome: string; descricao?: string; canais: string[] }) =>
    pede<{ integracao: Integration; token: string; endereco: string }>('POST', w(ws, '/integrations'), d),
  mudaIntegracao: (ws: string, id: string, d: { nome?: string; canais?: string[] }) =>
    pede<Integration>('PATCH', w(ws, `/integrations/${id}`), d),
  removeIntegracao: (ws: string, id: string) => pede<unknown>('DELETE', w(ws, `/integrations/${id}`)),
}
