import type {
  Aprovacao,
  ContaIa,
  Delegacao,
  Entrega,
  Execucao,
  Integracao,
  Rotina,
  Tarefa,
} from '@broto/tipos'
import { type EstadoGithubApp, pede, type RotinaD, w } from '../api'

export const apiTrabalho = {
  execucoes: (ws: string, estados?: string) =>
    pede<Execucao[]>('GET', w(ws, `/runs${estados ? `?estados=${estados}` : ''}`)),
  para: (ws: string, id: string) => pede<Execucao>('POST', w(ws, `/runs/${id}/stop`)),
  delegacoes: (ws: string, abertas = false) =>
    pede<Delegacao[]>('GET', w(ws, `/delegations${abertas ? '?abertas=1' : ''}`)),
  cancelaDelegacao: (ws: string, id: string) => pede<Delegacao>('POST', w(ws, `/delegations/${id}/cancel`)),
  aprovacoes: (ws: string, estado?: string) =>
    pede<Aprovacao[]>('GET', w(ws, `/approvals${estado ? `?estado=${estado}` : ''}`)),
  responde: (ws: string, id: string, resposta: string, versao?: string) =>
    pede<Aprovacao>('POST', w(ws, `/approvals/${id}`), {
      decisao: 'aprovada',
      resposta,
      ...(versao ? { versao } : {}),
    }),
  decide: (
    ws: string,
    id: string,
    decisao: 'aprovada' | 'recusada',
    sempre = false,
    como?: { metodo: 'toque' | 'segurar' | 'segurar_teclado'; segurouMs?: number },
    versao?: string,
    trabalho = false,
  ) =>
    pede<Aprovacao>('POST', w(ws, `/approvals/${id}`), {
      decisao,
      sempre,
      ...(trabalho ? { trabalho } : {}),
      ...(como ?? {}),
      ...(versao ? { versao } : {}),
    }),
  guardaSegredo: (ws: string, id: string, valor: string, usuario?: string, versao?: string) =>
    pede<Aprovacao>('POST', w(ws, `/approvals/${id}`), {
      decisao: 'aprovada',
      valor,
      ...(usuario ? { usuario } : {}),
      ...(versao ? { versao } : {}),
    }),

  tarefas: (ws: string) => pede<Tarefa[]>('GET', w(ws, '/tasks')),
  criaTarefa: (
    ws: string,
    d: {
      titulo: string
      descricao?: string
      agenteId?: string | null
      prazo?: number | null
      prioridade?: Tarefa['prioridade']
    },
  ) => pede<Tarefa>('POST', w(ws, '/tasks'), d),
  comentaTarefa: (ws: string, id: string, texto: string) =>
    pede<Tarefa>('POST', w(ws, `/tasks/${id}/comments`), { texto }),
  arquivaFeitas: (ws: string) => pede('POST', w(ws, '/tasks/archive-done')),
  mudaTarefa: (ws: string, id: string, d: Partial<Tarefa>) => pede<Tarefa>('PATCH', w(ws, `/tasks/${id}`), d),
  apagaTarefa: (ws: string, id: string) => pede('DELETE', w(ws, `/tasks/${id}`)),
  comecaTarefa: (ws: string, id: string) => pede<Execucao>('POST', w(ws, `/tasks/${id}/start`)),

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
  mudaRotina: (ws: string, id: string, d: Partial<Rotina>) =>
    pede<RotinaD>('PATCH', w(ws, `/routines/${id}`), d),
  rodaRotina: (ws: string, id: string) => pede('POST', w(ws, `/routines/${id}/run`)),
  execucoesDaRotina: (ws: string, id: string) => pede<Execucao[]>('GET', w(ws, `/routines/${id}/runs`)),
  apagaRotina: (ws: string, id: string) => pede('DELETE', w(ws, `/routines/${id}`)),

  entregas: (ws: string) => pede<Entrega[]>('GET', w(ws, '/deliveries')),
  urlEntrega: (ws: string, id: string) => `/api${w(ws, `/deliveries/${id}/file`)}`,

  modelosLocais: (ws: string) =>
    pede<import('../respostas').ResultadoModelosLocais>('GET', w(ws, '/ai-accounts/local')),
  testaModeloLocal: (ws: string, base: string, modelo: string) =>
    pede<{ capacidade: import('../respostas').CapacidadeLocal }>('POST', w(ws, '/ai-accounts/local/test'), {
      base,
      modelo,
    }).then((r) => r.capacidade),
  contasIa: (ws: string) => pede<ContaIa[]>('GET', w(ws, '/ai-accounts')),
  mudaContaIa: (
    ws: string,
    id: string,
    d: { apelido?: string; email?: string; plano?: string; estado?: 'ativa' | 'desativada' },
  ) => pede<ContaIa>('PATCH', w(ws, `/ai-accounts/${id}`), d),
  removeContaIa: (ws: string, id: string) =>
    pede<{ ok: true; voltaAte: number }>('DELETE', w(ws, `/ai-accounts/${id}`)),
  restauraContaIa: (ws: string, id: string) => pede<ContaIa>('POST', w(ws, `/ai-accounts/${id}/restore`)),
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
  ) => pede<ContaIa>('POST', w(ws, '/ai-accounts'), d),
  reordenaContasIa: (ws: string, ids: string[]) =>
    pede<unknown>('PATCH', w(ws, '/ai-accounts/reorder'), { ids }),
  entraClaude: (ws: string, contaId?: string) =>
    pede<{ id: string; url: string; estado: string }>(
      'POST',
      w(ws, '/ai-accounts/claude/sign-in'),
      contaId ? { contaId } : {},
    ),
  codigoClaude: (ws: string, entrada: string, codigo: string, apelido?: string) =>
    pede<ContaIa>('POST', w(ws, `/ai-accounts/claude/logins/${entrada}/code`), {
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
  integracoes: (ws: string) => pede<Integracao[]>('GET', w(ws, '/integrations')),
  criaIntegracao: (ws: string, d: { nome: string; descricao?: string; canais: string[] }) =>
    pede<{ integracao: Integracao; token: string; endereco: string }>('POST', w(ws, '/integrations'), d),
  mudaIntegracao: (ws: string, id: string, d: { nome?: string; canais?: string[] }) =>
    pede<Integracao>('PATCH', w(ws, `/integrations/${id}`), d),
  removeIntegracao: (ws: string, id: string) => pede<unknown>('DELETE', w(ws, `/integrations/${id}`)),
}
