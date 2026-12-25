import type {
  Access,
  Agent,
  ChannelException,
  ChatTelegram,
  Conversation,
  ConversationScope,
  LocalVoiceModel,
  Meeting,
  MeetingAction,
  MeetingModel,
  MeetingQuestion,
  MeetingSnippet,
  MeetingSummary,
  Message,
  Participant,
  Run,
  SituationSchedule,
  SpeechSide,
  SummaryBefore,
  Task,
  VoiceEngine,
  VoiceSituation,
  Workspace,
  WorkspaceSettings,
} from '@broto/types'
import { translate } from '@broto/types'
import {
  ApiError,
  type FileEntry,
  type LinkPreview,
  type MessageFinding,
  notifyFullDisk,
  type Panel,
  pede,
  type RoutineDetail,
  type Scheduled,
  type Start,
  w,
} from '../api'
import { drafts } from '../deviceDraft'

export const apiConversations = {
  painel: (ws: string) => pede<Panel>('GET', w(ws)),
  ajusta: (ws: string, d: { nome?: string; ajustes?: Partial<WorkspaceSettings> }) =>
    pede<Workspace>('PATCH', w(ws), d),
  inicio: (ws: string) => pede<Start>('GET', w(ws, '/home')),

  agente: (ws: string, id: string) =>
    pede<{
      agente: Agent
      execucoes: Run[]
      rotinas: RoutineDetail[]
      uso: { execucoes: number; entrada: number; saida: number }
    }>('GET', w(ws, `/agents/${id}`)),
  criaAgente: (ws: string, d: Partial<Agent>) =>
    pede<{ agente: Agent; conversaId: string }>('POST', w(ws, '/agents'), d),
  mudaAgente: (ws: string, id: string, d: Partial<Agent>) => pede<Agent>('PATCH', w(ws, `/agents/${id}`), d),
  arquiva: (ws: string, id: string) => pede<Agent>('POST', w(ws, `/agents/${id}/archive`)),
  duplica: (ws: string, id: string) =>
    pede<{ agente: Agent; conversaId: string }>('POST', w(ws, `/agents/${id}/duplicate`)),
  versoes: (ws: string, id: string) =>
    pede<{ em: number; por: string; instrucoes: string }[]>('GET', w(ws, `/agents/${id}/versions`)),
  conversaCom: (ws: string, id: string) => pede<Conversation>('POST', w(ws, `/agents/${id}/conversation`)),
  arquivos: (ws: string, id: string, folder = '.') =>
    pede<FileEntry[]>('GET', w(ws, `/agents/${id}/files?pasta=${encodeURIComponent(folder)}`)),
  urlArquivo: (ws: string, id: string, path: string) =>
    `/api${w(ws, `/agents/${id}/file?caminho=${encodeURIComponent(path)}`)}`,

  conversa: (ws: string, id: string) =>
    pede<{ conversa: Conversation; participantes: Participant[] }>('GET', w(ws, `/conversations/${id}`)),
  criaCanal: (ws: string, d: { nome: string; descricao?: string; agentes?: string[] }) =>
    pede<Conversation>('POST', w(ws, '/conversations'), d),
  participante: (ws: string, id: string, d: Participant & { remover?: boolean }) =>
    pede<Participant[]>('POST', w(ws, `/conversations/${id}/participants`), d),
  buscaMensagens: (ws: string, q: string, f: { de?: string; em?: string } = {}) =>
    pede<MessageFinding[]>(
      'GET',
      w(
        ws,
        `/messages/search?${new URLSearchParams({ q, ...(f.de ? { de: f.de } : {}), ...(f.em ? { em: f.em } : {}) })}`,
      ),
    ),
  escopo: (ws: string, id: string, agentId: string) =>
    pede<{ agenteId: string; escopo: ConversationScope }[]>(
      'GET',
      w(ws, `/conversations/${id}/scope?agente=${agentId}`),
    ),
  reduzEscopo: (ws: string, id: string, agentId: string, group: string, access: Access) =>
    pede<{ escopo: ConversationScope; desfazerAte: number }>(
      'POST',
      w(ws, `/conversations/${id}/scope/reduce`),
      { agenteId: agentId, grupo: group, acesso: access },
    ),
  desfazEscopo: (ws: string, id: string, agentId: string, group: string) =>
    pede<{ escopo: ConversationScope }>('POST', w(ws, `/conversations/${id}/scope/undo`), {
      agenteId: agentId,
      grupo: group,
    }),
  previa: (ws: string, url: string) =>
    pede<{ previa: LinkPreview | null }>('GET', w(ws, `/preview?url=${encodeURIComponent(url)}`)),
  reage: (ws: string, messageId: string, emoji: string) =>
    pede<Message>('POST', w(ws, `/messages/${messageId}/reaction`), { emoji }),
  agendaMensagem: (
    ws: string,
    conversationId: string,
    text: string,
    when: number,
    threadId: string | null = null,
  ) =>
    pede<Scheduled>('POST', w(ws, `/conversations/${conversationId}/scheduled`), {
      texto: text,
      quando: when,
      threadId,
    }),
  agendadas: (ws: string) => pede<Scheduled[]>('GET', w(ws, '/scheduled')),
  cancelaAgendada: (ws: string, id: string) => pede<Scheduled>('DELETE', w(ws, `/scheduled/${id}`)),
  restauraAgendada: (ws: string, id: string) => pede<Scheduled>('POST', w(ws, `/scheduled/${id}/restore`)),
  tentaAgendadaDeNovo: (ws: string, id: string) => pede<Scheduled>('POST', w(ws, `/scheduled/${id}/retry`)),
  vota: (ws: string, messageId: string, options: number[]) =>
    pede<Message>('POST', w(ws, `/messages/${messageId}/vote`), { opcoes: options }),
  escolhe: (ws: string, messageId: string, option: number) =>
    pede<{ mensagem: Message; resposta: Message }>('POST', w(ws, `/messages/${messageId}/choice`), {
      opcao: option,
    }),
  telegram: (ws: string) =>
    pede<{ bot: { usuario: string } | null; podeConfigurar: boolean; chats: ChatTelegram[] }>(
      'GET',
      w(ws, '/telegram'),
    ),
  ligaTelegram: (ws: string, token: string) =>
    pede<{ usuario: string }>('PUT', w(ws, '/telegram'), { token }),
  tiraTelegram: (ws: string) => pede('DELETE', w(ws, '/telegram')),
  linkTelegram: (ws: string, agentId: string) =>
    pede<{ link: string; expiraEm: number }>('POST', w(ws, '/telegram/link'), { agenteId: agentId }),
  desligaTelegram: (ws: string, id: string) => pede('DELETE', w(ws, `/telegram/chats/${id}`)),
  mensagens: (ws: string, id: string, thread?: string) =>
    pede<Message[]>('GET', w(ws, `/conversations/${id}/messages${thread ? `?thread=${thread}` : ''}`)),
  envia: (
    ws: string,
    id: string,
    text: string,
    threadId: string | null = null,
    attachments: string[] = [],
    voice?: { anexo: string; duracaoMs: number; transcricao?: string },
  ) =>
    pede<Message>('POST', w(ws, `/conversations/${id}/messages`), {
      texto: text,
      threadId,
      ...(attachments.length ? { anexos: attachments } : {}),
      ...(voice ? { voz: voice } : {}),
    }),
  anexa: async (ws: string, conversationId: string, f: File) => {
    const r = await fetch(`/api${w(ws, `/conversations/${conversationId}/attachments`)}`, {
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
    if (!r.ok || !d.id) throw new Error(d.erro ?? translate('client.uploadFailed'))
    return d as { id: string }
  },
  urlAnexo: (ws: string, id: string) => `/api${w(ws, `/attachments/${id}`)}`,
  voz: (ws: string) => pede<VoiceSituation>('GET', w(ws, '/voice')),
  escolheVoz: (ws: string, body: { motor: VoiceEngine | null; chave?: string | null }) =>
    pede<VoiceSituation>('PUT', w(ws, '/voice'), body),
  baixaVoz: (ws: string, id: LocalVoiceModel) => pede<VoiceSituation>('POST', w(ws, `/voice/local/${id}`)),
  apagaVoz: (ws: string, id: LocalVoiceModel) => pede<VoiceSituation>('DELETE', w(ws, `/voice/local/${id}`)),
  dita: async (ws: string, wav: Uint8Array<ArrayBuffer>) => {
    const r = await fetch(`/api${w(ws, '/voice/transcribe')}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'audio/wav' },
      body: new Blob([wav], { type: 'audio/wav' }),
    })
    const d = (await r.json().catch(() => ({}))) as { texto?: string; erro?: string }
    if (!r.ok) throw new ApiError(r.status, d.erro ?? translate('client.transcribeFailed'))
    return d.texto ?? ''
  },
  agenda: (ws: string) => pede<SituationSchedule>('GET', w(ws, '/calendar')),
  ligaAgenda: (ws: string) => pede<{ url: string }>('POST', w(ws, '/calendar/google/connect')),
  desligaAgenda: (ws: string) => pede('DELETE', w(ws, '/calendar/google')),
  reunioes: (ws: string) => pede<Meeting[]>('GET', w(ws, '/meetings')),
  reuniao: (ws: string, id: string) =>
    pede<{
      reuniao: Meeting
      trechos: MeetingSnippet[]
      acoes?: MeetingAction[]
      resumos?: MeetingSummary[]
    }>('GET', w(ws, `/meetings/${id}`)),
  acoesReunioes: (ws: string) =>
    pede<(MeetingAction & { titulo: string })[]>('GET', w(ws, '/meetings/actions')),
  marcaAcaoReuniao: (ws: string, id: string, done: boolean) =>
    pede<MeetingAction>('PATCH', w(ws, `/meetings/actions/${id}`), { feita: done }),
  acaoViraTarefa: (ws: string, id: string) => pede<Task>('POST', w(ws, `/meetings/actions/${id}/task`)),
  propostaNotas: (ws: string, id: string, request: string) =>
    pede<{ texto: string }>('POST', w(ws, `/meetings/${id}/proposal`), { pedido: request }),
  corrigeNomeReuniao: (ws: string, id: string, from: string, target: string) =>
    pede<{ reuniao: Meeting; trechos: MeetingSnippet[]; trocas: number }>(
      'POST',
      w(ws, `/meetings/${id}/correct`),
      {
        de: from,
        para: target,
      },
    ),
  resumoAntes: (ws: string, eventId: string) =>
    pede<SummaryBefore | null>('GET', w(ws, `/calendar/${encodeURIComponent(eventId)}/before`)),
  dicionarioVoz: (ws: string) => pede<string[]>('GET', w(ws, '/voice/dictionary')),
  poeNoDicionario: (ws: string, term: string) =>
    pede<string[]>('POST', w(ws, '/voice/dictionary'), { termo: term }),
  tiraDoDicionario: (ws: string, term: string) =>
    pede<string[]>('DELETE', w(ws, `/voice/dictionary/${encodeURIComponent(term)}`)),
  criaReuniao: (ws: string, title: string, eventId?: string) =>
    pede<Meeting>('POST', w(ws, '/meetings'), { titulo: title, ...(eventId ? { eventoId: eventId } : {}) }),
  mudaReuniao: (ws: string, id: string, d: { titulo?: string; notas?: string; resumo?: string }) =>
    pede<Meeting>('PATCH', w(ws, `/meetings/${id}`), d),
  apagaReuniao: (ws: string, id: string) => pede('DELETE', w(ws, `/meetings/${id}`)),
  terminaReuniao: (ws: string, id: string) => pede<Meeting>('POST', w(ws, `/meetings/${id}/finish`)),
  retranscreveReuniao: (ws: string, id: string) =>
    pede<{ ok: true }>('POST', w(ws, `/meetings/${id}/retranscribe`)),
  resumeReuniao: (ws: string, id: string, model?: MeetingModel) =>
    pede<Meeting>('POST', w(ws, `/meetings/${id}/summarize`), model ? { modelo: model } : {}),
  perguntaReuniao: (ws: string, meetingId: string | null, question: string, history: MeetingQuestion[]) =>
    pede<MeetingQuestion>('POST', w(ws, meetingId ? `/meetings/${meetingId}/ask` : '/meetings/ask'), {
      pergunta: question,
      historico: history,
    }),
  trechoReuniao: async (
    ws: string,
    id: string,
    t: { quem: SpeechSide; inicio: number; fim: number; wav: Uint8Array<ArrayBuffer> },
  ) => {
    const q = `quem=${t.quem}&inicio=${Math.round(t.inicio)}&fim=${Math.round(t.fim)}`
    const r = await fetch(`/api${w(ws, `/meetings/${id}/excerpts`)}?${q}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'audio/wav' },
      body: new Blob([t.wav], { type: 'audio/wav' }),
    })
    const d = (await r.json().catch(() => ({}))) as {
      trecho?: MeetingSnippet | null
      erro?: string
      disco?: unknown
    }
    if (r.status === 507) notifyFullDisk(d.disco)
    if (!r.ok) throw new ApiError(r.status, d.erro ?? translate('client.transcribeFailed'))
    return d.trecho ?? null
  },
  lida: (ws: string, id: string) => pede('POST', w(ws, `/conversations/${id}/read`)),
  mudaConversa: (
    ws: string,
    id: string,
    d: { nome?: string; descricao?: string; permissoes?: ChannelException[] },
  ) => pede<Conversation>('PATCH', w(ws, `/conversations/${id}`), d),
  apagaConversa: async (ws: string, id: string) => {
    const r = await pede('DELETE', w(ws, `/conversations/${id}`))
    drafts.apagaDaConversa(ws, id)
    return r
  },
  editaMensagem: (ws: string, id: string, text: string) =>
    pede<Message>('PATCH', w(ws, `/messages/${id}`), { texto: text }),
  refaz: (ws: string, id: string, threadId: string | null = null) =>
    pede<Run>('POST', w(ws, `/conversations/${id}/redo`), { threadId }),
}
