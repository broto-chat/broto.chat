import type { AiAccount, Approval, Delegation, Delivery, Integration, Routine, Run, Task } from '@broto/types'
import { type EstadoGithubApp, pede, type RotinaD, w } from '../api'

export const apiTrabalho = {
  execucoes: (ws: string, estados?: string) =>
    pede<Run[]>('GET', w(ws, `/runs${estados ? `?estados=${estados}` : ''}`)),
  para: (ws: string, id: string) => pede<Run>('POST', w(ws, `/runs/${id}/stop`)),
  delegacoes: (ws: string, abertas = false) =>
    pede<Delegation[]>('GET', w(ws, `/delegations${abertas ? '?abertas=1' : ''}`)),
  cancelaDelegacao: (ws: string, id: string) => pede<Delegation>('POST', w(ws, `/delegations/${id}/cancel`)),
  aprovacoes: (ws: string, estado?: string) =>
    pede<Approval[]>('GET', w(ws, `/approvals${estado ? `?estado=${estado}` : ''}`)),
  responde: (ws: string, id: string, resposta: string, versao?: string) =>
    pede<Approval>('POST', w(ws, `/approvals/${id}`), {
      decisao: 'approved',
      resposta,
      ...(versao ? { versao } : {}),
    }),
  decide: (
    ws: string,
    id: string,
    decisao: 'approved' | 'declined',
    sempre = false,
    como?: { metodo: 'tap' | 'hold' | 'hold_keyboard'; segurouMs?: number },
    versao?: string,
    trabalho = false,
  ) =>
    pede<Approval>('POST', w(ws, `/approvals/${id}`), {
      decisao,
      sempre,
      ...(trabalho ? { trabalho } : {}),
      ...(como ?? {}),
      ...(versao ? { versao } : {}),
    }),
  guardaSegredo: (ws: string, id: string, valor: string, usuario?: string, versao?: string) =>
    pede<Approval>('POST', w(ws, `/approvals/${id}`), {
      decisao: 'approved',
      valor,
      ...(usuario ? { usuario } : {}),
      ...(versao ? { versao } : {}),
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
  comentaTarefa: (ws: string, id: string, texto: string) =>
    pede<Task>('POST', w(ws, `/tasks/${id}/comments`), { texto }),
  arquivaFeitas: (ws: string) => pede('POST', w(ws, '/tasks/archive-done')),
  mudaTarefa: (ws: string, id: string, d: Partial<Task>) => pede<Task>('PATCH', w(ws, `/tasks/${id}`), d),
  apagaTarefa: (ws: string, id: string) => pede('DELETE', w(ws, `/tasks/${id}`)),
  comecaTarefa: (ws: string, id: string) => pede<Run>('POST', w(ws, `/tasks/${id}/start`)),

  rotinas: (ws: string) => pede<RotinaD[]>('GET', w(ws, '/routines')),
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
  ) => pede<RotinaD & { url?: string | null }>('POST', w(ws, '/routines'), d),
  novaUrlRotina: (ws: string, id: string) =>
    pede<RotinaD & { url: string }>('POST', w(ws, `/routines/${id}/new-url`)),
  mudaRotina: (ws: string, id: string, d: Partial<Routine>) =>
    pede<RotinaD>('PATCH', w(ws, `/routines/${id}`), d),
  rodaRotina: (ws: string, id: string) => pede('POST', w(ws, `/routines/${id}/run`)),
  execucoesDaRotina: (ws: string, id: string) => pede<Run[]>('GET', w(ws, `/routines/${id}/runs`)),
  apagaRotina: (ws: string, id: string) => pede('DELETE', w(ws, `/routines/${id}`)),

  entregas: (ws: string) => pede<Delivery[]>('GET', w(ws, '/deliveries')),
  urlEntrega: (ws: string, id: string) => `/api${w(ws, `/deliveries/${id}/file`)}`,
  textoEntrega: (ws: string, id: string) =>
    fetch(`/api${w(ws, `/deliveries/${id}/file`)}`, { credentials: 'same-origin' }).then((r) => {
      if (!r.ok) throw new Error(r.statusText)
      return r.text()
    }),

  modelosLocais: (ws: string) =>
    pede<import('../respostas').ResultadoModelosLocais>('GET', w(ws, '/ai-accounts/local')),
  testaModeloLocal: (ws: string, base: string, modelo: string) =>
    pede<{ capacidade: import('../respostas').CapacidadeLocal }>('POST', w(ws, '/ai-accounts/local/test'), {
      base,
      modelo,
    }).then((r) => r.capacidade),
  contasIa: (ws: string) => pede<AiAccount[]>('GET', w(ws, '/ai-accounts')),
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
  entraClaude: (ws: string, contaId?: string) =>
    pede<{ id: string; url: string; estado: string }>(
      'POST',
      w(ws, '/ai-accounts/claude/sign-in'),
      contaId ? { contaId } : {},
    ),
  codigoClaude: (ws: string, entrada: string, codigo: string, apelido?: string) =>
    pede<AiAccount>('POST', w(ws, `/ai-accounts/claude/logins/${entrada}/code`), {
      codigo,
      ...(apelido ? { apelido } : {}),
    }),
  cancelaEntradaClaude: (ws: string, entrada: string) =>
    pede<unknown>('DELETE', w(ws, `/ai-accounts/claude/logins/${entrada}`)),

  githubApp: (ws: string) => pede<EstadoGithubApp>('GET', w(ws, '/github-app')),
  githubManifest: (ws: string, organizacao?: string) =>
    pede<{ acao: string; manifest: unknown }>(
      'POST',
      w(ws, '/github-app/manifest'),
      organizacao ? { organizacao } : {},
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
