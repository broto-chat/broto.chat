import type {
  Agent,
  ChannelException,
  ChatTelegram,
  Conversation,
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
} from '@broto/tipos'
import { translate } from '@broto/tipos'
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
  ajusta: (ws: string, d: { nome?: string; ajustes?: Partial<WorkspaceSettings> }) =>
    pede<Workspace>('PATCH', w(ws), d),
  inicio: (ws: string) => pede<Inicio>('GET', w(ws, '/home')),

  agente: (ws: string, id: string) =>
    pede<{
      agente: Agent
      execucoes: Run[]
      rotinas: RotinaD[]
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
  arquivos: (ws: string, id: string, pasta = '.') =>
    pede<Arquivo[]>('GET', w(ws, `/agents/${id}/files?pasta=${encodeURIComponent(pasta)}`)),
  urlArquivo: (ws: string, id: string, caminho: string) =>
    `/api${w(ws, `/agents/${id}/file?caminho=${encodeURIComponent(caminho)}`)}`,

  conversa: (ws: string, id: string) =>
    pede<{ conversa: Conversation; participantes: Participant[] }>('GET', w(ws, `/conversations/${id}`)),
  criaCanal: (ws: string, d: { nome: string; descricao?: string; agentes?: string[] }) =>
    pede<Conversation>('POST', w(ws, '/conversations'), d),
  participante: (ws: string, id: string, d: Participant & { remover?: boolean }) =>
    pede<Participant[]>('POST', w(ws, `/conversations/${id}/participants`), d),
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
    pede<Message>('POST', w(ws, `/messages/${mensagemId}/reaction`), { emoji }),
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
    pede<Message>('POST', w(ws, `/messages/${mensagemId}/vote`), { opcoes }),
  escolhe: (ws: string, mensagemId: string, opcao: number) =>
    pede<{ mensagem: Message; resposta: Message }>('POST', w(ws, `/messages/${mensagemId}/choice`), {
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
    pede<Message[]>('GET', w(ws, `/conversations/${id}/messages${thread ? `?thread=${thread}` : ''}`)),
  envia: (
    ws: string,
    id: string,
    texto: string,
    threadId: string | null = null,
    anexos: string[] = [],
    voz?: { anexo: string; duracaoMs: number; transcricao?: string },
  ) =>
    pede<Message>('POST', w(ws, `/conversations/${id}/messages`), {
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
    if (!r.ok || !d.id) throw new Error(d.erro ?? translate('client.uploadFailed'))
    return d as { id: string }
  },
  urlAnexo: (ws: string, id: string) => `/api${w(ws, `/attachments/${id}`)}`,
  voz: (ws: string) => pede<VoiceSituation>('GET', w(ws, '/voice')),
  escolheVoz: (ws: string, corpo: { motor: VoiceEngine | null; chave?: string | null }) =>
    pede<VoiceSituation>('PUT', w(ws, '/voice'), corpo),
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
    if (!r.ok) throw new ErroApi(r.status, d.erro ?? translate('client.transcribeFailed'))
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
  marcaAcaoReuniao: (ws: string, id: string, feita: boolean) =>
    pede<MeetingAction>('PATCH', w(ws, `/meetings/actions/${id}`), { feita }),
  acaoViraTarefa: (ws: string, id: string) => pede<Task>('POST', w(ws, `/meetings/actions/${id}/task`)),
  propostaNotas: (ws: string, id: string, pedido: string) =>
    pede<{ texto: string }>('POST', w(ws, `/meetings/${id}/proposal`), { pedido }),
  corrigeNomeReuniao: (ws: string, id: string, de: string, para: string) =>
    pede<{ reuniao: Meeting; trechos: MeetingSnippet[]; trocas: number }>(
      'POST',
      w(ws, `/meetings/${id}/correct`),
      {
        de,
        para,
      },
    ),
  resumoAntes: (ws: string, eventoId: string) =>
    pede<SummaryBefore | null>('GET', w(ws, `/calendar/${encodeURIComponent(eventoId)}/before`)),
  dicionarioVoz: (ws: string) => pede<string[]>('GET', w(ws, '/voice/dictionary')),
  poeNoDicionario: (ws: string, termo: string) =>
    pede<string[]>('POST', w(ws, '/voice/dictionary'), { termo }),
  tiraDoDicionario: (ws: string, termo: string) =>
    pede<string[]>('DELETE', w(ws, `/voice/dictionary/${encodeURIComponent(termo)}`)),
  criaReuniao: (ws: string, titulo: string, eventoId?: string) =>
    pede<Meeting>('POST', w(ws, '/meetings'), { titulo, ...(eventoId ? { eventoId } : {}) }),
  mudaReuniao: (ws: string, id: string, d: { titulo?: string; notas?: string; resumo?: string }) =>
    pede<Meeting>('PATCH', w(ws, `/meetings/${id}`), d),
  apagaReuniao: (ws: string, id: string) => pede('DELETE', w(ws, `/meetings/${id}`)),
  terminaReuniao: (ws: string, id: string) => pede<Meeting>('POST', w(ws, `/meetings/${id}/finish`)),
  retranscreveReuniao: (ws: string, id: string) =>
    pede<{ ok: true }>('POST', w(ws, `/meetings/${id}/retranscribe`)),
  resumeReuniao: (ws: string, id: string, modelo?: MeetingModel) =>
    pede<Meeting>('POST', w(ws, `/meetings/${id}/summarize`), modelo ? { modelo } : {}),
  perguntaReuniao: (ws: string, reuniaoId: string | null, pergunta: string, historico: MeetingQuestion[]) =>
    pede<MeetingQuestion>('POST', w(ws, reuniaoId ? `/meetings/${reuniaoId}/ask` : '/meetings/ask'), {
      pergunta,
      historico,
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
    if (r.status === 507) avisaDiscoCheio(d.disco)
    if (!r.ok) throw new ErroApi(r.status, d.erro ?? translate('client.transcribeFailed'))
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
    rascunhos.apagaDaConversa(ws, id)
    return r
  },
  editaMensagem: (ws: string, id: string, texto: string) =>
    pede<Message>('PATCH', w(ws, `/messages/${id}`), { texto }),
  refaz: (ws: string, id: string, threadId: string | null = null) =>
    pede<Run>('POST', w(ws, `/conversations/${id}/redo`), { threadId }),
}
