import type {
  AcaoDeReuniao,
  Agente,
  AjustesWorkspace,
  ChatTelegram,
  Conversa,
  ExcecaoCanal,
  Execucao,
  LadoDaFala,
  Mensagem,
  ModeloReuniao,
  ModeloVozLocal,
  MotorVoz,
  Participante,
  PerguntaReuniao,
  ResumoAntes,
  ResumoDeReuniao,
  Reuniao,
  SituacaoAgenda,
  SituacaoVoz,
  Tarefa,
  TrechoReuniao,
  Workspace,
} from '@broto/tipos'
import { traduz } from '@broto/tipos'
import {
  type AchadoMensagem,
  type Agendada,
  type Arquivo,
  avisaDiscoCheio,
  ErroApi,
  type Inicio,
  type Painel,
  type PreviaLink,
  pede,
  type RotinaD,
  w,
} from '../api'
import { rascunhos } from '../rascunhoNoAparelho'

export const apiConversas = {
  painel: (ws: string) => pede<Painel>('GET', w(ws)),
  ajusta: (ws: string, d: { nome?: string; ajustes?: Partial<AjustesWorkspace> }) =>
    pede<Workspace>('PATCH', w(ws), d),
  inicio: (ws: string) => pede<Inicio>('GET', w(ws, '/home')),

  agente: (ws: string, id: string) =>
    pede<{
      agente: Agente
      execucoes: Execucao[]
      rotinas: RotinaD[]
      uso: { execucoes: number; entrada: number; saida: number }
    }>('GET', w(ws, `/agents/${id}`)),
  criaAgente: (ws: string, d: Partial<Agente>) =>
    pede<{ agente: Agente; conversaId: string }>('POST', w(ws, '/agents'), d),
  mudaAgente: (ws: string, id: string, d: Partial<Agente>) =>
    pede<Agente>('PATCH', w(ws, `/agents/${id}`), d),
  arquiva: (ws: string, id: string) => pede<Agente>('POST', w(ws, `/agents/${id}/archive`)),
  duplica: (ws: string, id: string) =>
    pede<{ agente: Agente; conversaId: string }>('POST', w(ws, `/agents/${id}/duplicate`)),
  versoes: (ws: string, id: string) =>
    pede<{ em: number; por: string; instrucoes: string }[]>('GET', w(ws, `/agents/${id}/versions`)),
  conversaCom: (ws: string, id: string) => pede<Conversa>('POST', w(ws, `/agents/${id}/conversation`)),
  arquivos: (ws: string, id: string, pasta = '.') =>
    pede<Arquivo[]>('GET', w(ws, `/agents/${id}/files?pasta=${encodeURIComponent(pasta)}`)),
  urlArquivo: (ws: string, id: string, caminho: string) =>
    `/api${w(ws, `/agents/${id}/file?caminho=${encodeURIComponent(caminho)}`)}`,

  conversa: (ws: string, id: string) =>
    pede<{ conversa: Conversa; participantes: Participante[] }>('GET', w(ws, `/conversations/${id}`)),
  criaCanal: (ws: string, d: { nome: string; descricao?: string; agentes?: string[] }) =>
    pede<Conversa>('POST', w(ws, '/conversations'), d),
  participante: (ws: string, id: string, d: Participante & { remover?: boolean }) =>
    pede<Participante[]>('POST', w(ws, `/conversations/${id}/participants`), d),
  buscaMensagens: (ws: string, q: string, f: { de?: string; em?: string } = {}) =>
    pede<AchadoMensagem[]>(
      'GET',
      w(
        ws,
        `/messages/search?${new URLSearchParams({ q, ...(f.de ? { de: f.de } : {}), ...(f.em ? { em: f.em } : {}) })}`,
      ),
    ),
  previa: (ws: string, url: string) =>
    pede<{ previa: PreviaLink | null }>('GET', w(ws, `/preview?url=${encodeURIComponent(url)}`)),
  reage: (ws: string, mensagemId: string, emoji: string) =>
    pede<Mensagem>('POST', w(ws, `/messages/${mensagemId}/reaction`), { emoji }),
  agendaMensagem: (
    ws: string,
    conversaId: string,
    texto: string,
    quando: number,
    threadId: string | null = null,
  ) => pede<Agendada>('POST', w(ws, `/conversations/${conversaId}/scheduled`), { texto, quando, threadId }),
  agendadas: (ws: string) => pede<Agendada[]>('GET', w(ws, '/scheduled')),
  cancelaAgendada: (ws: string, id: string) => pede<Agendada>('DELETE', w(ws, `/scheduled/${id}`)),
  tentaAgendadaDeNovo: (ws: string, id: string) => pede<Agendada>('POST', w(ws, `/scheduled/${id}/retry`)),
  vota: (ws: string, mensagemId: string, opcoes: number[]) =>
    pede<Mensagem>('POST', w(ws, `/messages/${mensagemId}/vote`), { opcoes }),
  escolhe: (ws: string, mensagemId: string, opcao: number) =>
    pede<{ mensagem: Mensagem; resposta: Mensagem }>('POST', w(ws, `/messages/${mensagemId}/choice`), {
      opcao,
    }),
  telegram: (ws: string) =>
    pede<{ bot: { usuario: string } | null; podeConfigurar: boolean; chats: ChatTelegram[] }>(
      'GET',
      w(ws, '/telegram'),
    ),
  ligaTelegram: (ws: string, token: string) =>
    pede<{ usuario: string }>('PUT', w(ws, '/telegram'), { token }),
  tiraTelegram: (ws: string) => pede('DELETE', w(ws, '/telegram')),
  linkTelegram: (ws: string, agenteId: string) =>
    pede<{ link: string; expiraEm: number }>('POST', w(ws, '/telegram/link'), { agenteId }),
  desligaTelegram: (ws: string, id: string) => pede('DELETE', w(ws, `/telegram/chats/${id}`)),
  mensagens: (ws: string, id: string, thread?: string) =>
    pede<Mensagem[]>('GET', w(ws, `/conversations/${id}/messages${thread ? `?thread=${thread}` : ''}`)),
  envia: (
    ws: string,
    id: string,
    texto: string,
    threadId: string | null = null,
    anexos: string[] = [],
    voz?: { anexo: string; duracaoMs: number; transcricao?: string },
  ) =>
    pede<Mensagem>('POST', w(ws, `/conversations/${id}/messages`), {
      texto,
      threadId,
      ...(anexos.length ? { anexos } : {}),
      ...(voz ? { voz } : {}),
    }),
  anexa: async (ws: string, conversaId: string, f: File) => {
    const r = await fetch(`/api${w(ws, `/conversations/${conversaId}/attachments`)}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'content-type': 'application/octet-stream',
        'x-nome': encodeURIComponent(f.name),
        'x-tipo': f.type,
      },
      body: f,
    })
    const d = (await r.json().catch(() => ({}))) as { id?: string; erro?: string }
    if (!r.ok || !d.id) throw new Error(d.erro ?? traduz('client.uploadFailed'))
    return d as { id: string }
  },
  urlAnexo: (ws: string, id: string) => `/api${w(ws, `/attachments/${id}`)}`,
  voz: (ws: string) => pede<SituacaoVoz>('GET', w(ws, '/voice')),
  escolheVoz: (ws: string, corpo: { motor: MotorVoz | null; chave?: string | null }) =>
    pede<SituacaoVoz>('PUT', w(ws, '/voice'), corpo),
  baixaVoz: (ws: string, id: ModeloVozLocal) => pede<SituacaoVoz>('POST', w(ws, `/voice/local/${id}`)),
  apagaVoz: (ws: string, id: ModeloVozLocal) => pede<SituacaoVoz>('DELETE', w(ws, `/voice/local/${id}`)),
  dita: async (ws: string, wav: Uint8Array<ArrayBuffer>) => {
    const r = await fetch(`/api${w(ws, '/voice/transcribe')}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'audio/wav' },
      body: new Blob([wav], { type: 'audio/wav' }),
    })
    const d = (await r.json().catch(() => ({}))) as { texto?: string; erro?: string }
    if (!r.ok) throw new ErroApi(r.status, d.erro ?? traduz('client.transcribeFailed'))
    return d.texto ?? ''
  },
  agenda: (ws: string) => pede<SituacaoAgenda>('GET', w(ws, '/calendar')),
  ligaAgenda: (ws: string) => pede<{ url: string }>('POST', w(ws, '/calendar/google/connect')),
  desligaAgenda: (ws: string) => pede('DELETE', w(ws, '/calendar/google')),
  reunioes: (ws: string) => pede<Reuniao[]>('GET', w(ws, '/meetings')),
  reuniao: (ws: string, id: string) =>
    pede<{
      reuniao: Reuniao
      trechos: TrechoReuniao[]
      acoes?: AcaoDeReuniao[]
      resumos?: ResumoDeReuniao[]
    }>('GET', w(ws, `/meetings/${id}`)),
  acoesReunioes: (ws: string) =>
    pede<(AcaoDeReuniao & { titulo: string })[]>('GET', w(ws, '/meetings/actions')),
  marcaAcaoReuniao: (ws: string, id: string, feita: boolean) =>
    pede<AcaoDeReuniao>('PATCH', w(ws, `/meetings/actions/${id}`), { feita }),
  acaoViraTarefa: (ws: string, id: string) => pede<Tarefa>('POST', w(ws, `/meetings/actions/${id}/task`)),
  propostaNotas: (ws: string, id: string, pedido: string) =>
    pede<{ texto: string }>('POST', w(ws, `/meetings/${id}/proposal`), { pedido }),
  corrigeNomeReuniao: (ws: string, id: string, de: string, para: string) =>
    pede<{ reuniao: Reuniao; trechos: TrechoReuniao[]; trocas: number }>(
      'POST',
      w(ws, `/meetings/${id}/correct`),
      {
        de,
        para,
      },
    ),
  resumoAntes: (ws: string, eventoId: string) =>
    pede<ResumoAntes | null>('GET', w(ws, `/calendar/${encodeURIComponent(eventoId)}/before`)),
  dicionarioVoz: (ws: string) => pede<string[]>('GET', w(ws, '/voice/dictionary')),
  poeNoDicionario: (ws: string, termo: string) =>
    pede<string[]>('POST', w(ws, '/voice/dictionary'), { termo }),
  tiraDoDicionario: (ws: string, termo: string) =>
    pede<string[]>('DELETE', w(ws, `/voice/dictionary/${encodeURIComponent(termo)}`)),
  criaReuniao: (ws: string, titulo: string, eventoId?: string) =>
    pede<Reuniao>('POST', w(ws, '/meetings'), { titulo, ...(eventoId ? { eventoId } : {}) }),
  mudaReuniao: (ws: string, id: string, d: { titulo?: string; notas?: string; resumo?: string }) =>
    pede<Reuniao>('PATCH', w(ws, `/meetings/${id}`), d),
  apagaReuniao: (ws: string, id: string) => pede('DELETE', w(ws, `/meetings/${id}`)),
  terminaReuniao: (ws: string, id: string) => pede<Reuniao>('POST', w(ws, `/meetings/${id}/finish`)),
  retranscreveReuniao: (ws: string, id: string) =>
    pede<{ ok: true }>('POST', w(ws, `/meetings/${id}/retranscribe`)),
  resumeReuniao: (ws: string, id: string, modelo?: ModeloReuniao) =>
    pede<Reuniao>('POST', w(ws, `/meetings/${id}/summarize`), modelo ? { modelo } : {}),
  perguntaReuniao: (ws: string, reuniaoId: string | null, pergunta: string, historico: PerguntaReuniao[]) =>
    pede<PerguntaReuniao>('POST', w(ws, reuniaoId ? `/meetings/${reuniaoId}/ask` : '/meetings/ask'), {
      pergunta,
      historico,
    }),
  trechoReuniao: async (
    ws: string,
    id: string,
    t: { quem: LadoDaFala; inicio: number; fim: number; wav: Uint8Array<ArrayBuffer> },
  ) => {
    const q = `quem=${t.quem}&inicio=${Math.round(t.inicio)}&fim=${Math.round(t.fim)}`
    const r = await fetch(`/api${w(ws, `/meetings/${id}/excerpts`)}?${q}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'audio/wav' },
      body: new Blob([t.wav], { type: 'audio/wav' }),
    })
    const d = (await r.json().catch(() => ({}))) as {
      trecho?: TrechoReuniao | null
      erro?: string
      disco?: unknown
    }
    if (r.status === 507) avisaDiscoCheio(d.disco)
    if (!r.ok) throw new ErroApi(r.status, d.erro ?? traduz('client.transcribeFailed'))
    return d.trecho ?? null
  },
  lida: (ws: string, id: string) => pede('POST', w(ws, `/conversations/${id}/read`)),
  mudaConversa: (
    ws: string,
    id: string,
    d: { nome?: string; descricao?: string; permissoes?: ExcecaoCanal[] },
  ) => pede<Conversa>('PATCH', w(ws, `/conversations/${id}`), d),
  apagaConversa: async (ws: string, id: string) => {
    const r = await pede('DELETE', w(ws, `/conversations/${id}`))
    rascunhos.apagaDaConversa(ws, id)
    return r
  },
  editaMensagem: (ws: string, id: string, texto: string) =>
    pede<Mensagem>('PATCH', w(ws, `/messages/${id}`), { texto }),
  refaz: (ws: string, id: string, threadId: string | null = null) =>
    pede<Execucao>('POST', w(ws, `/conversations/${id}/redo`), { threadId }),
}
