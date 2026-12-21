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
  inicio: (ws: string) => pede<Inicio>('GET', w(ws, '/inicio')),

  agente: (ws: string, id: string) =>
    pede<{
      agente: Agente
      execucoes: Execucao[]
      rotinas: RotinaD[]
      uso: { execucoes: number; entrada: number; saida: number }
    }>('GET', w(ws, `/agentes/${id}`)),
  criaAgente: (ws: string, d: Partial<Agente>) =>
    pede<{ agente: Agente; conversaId: string }>('POST', w(ws, '/agentes'), d),
  mudaAgente: (ws: string, id: string, d: Partial<Agente>) =>
    pede<Agente>('PATCH', w(ws, `/agentes/${id}`), d),
  arquiva: (ws: string, id: string) => pede<Agente>('POST', w(ws, `/agentes/${id}/arquivar`)),
  duplica: (ws: string, id: string) =>
    pede<{ agente: Agente; conversaId: string }>('POST', w(ws, `/agentes/${id}/duplicar`)),
  versoes: (ws: string, id: string) =>
    pede<{ em: number; por: string; instrucoes: string }[]>('GET', w(ws, `/agentes/${id}/versoes`)),
  conversaCom: (ws: string, id: string) => pede<Conversa>('POST', w(ws, `/agentes/${id}/conversa`)),
  arquivos: (ws: string, id: string, pasta = '.') =>
    pede<Arquivo[]>('GET', w(ws, `/agentes/${id}/arquivos?pasta=${encodeURIComponent(pasta)}`)),
  urlArquivo: (ws: string, id: string, caminho: string) =>
    `/api${w(ws, `/agentes/${id}/arquivo?caminho=${encodeURIComponent(caminho)}`)}`,

  conversa: (ws: string, id: string) =>
    pede<{ conversa: Conversa; participantes: Participante[] }>('GET', w(ws, `/conversas/${id}`)),
  criaCanal: (ws: string, d: { nome: string; descricao?: string; agentes?: string[] }) =>
    pede<Conversa>('POST', w(ws, '/conversas'), d),
  participante: (ws: string, id: string, d: Participante & { remover?: boolean }) =>
    pede<Participante[]>('POST', w(ws, `/conversas/${id}/participantes`), d),
  buscaMensagens: (ws: string, q: string, f: { de?: string; em?: string } = {}) =>
    pede<AchadoMensagem[]>(
      'GET',
      w(
        ws,
        `/mensagens/busca?${new URLSearchParams({ q, ...(f.de ? { de: f.de } : {}), ...(f.em ? { em: f.em } : {}) })}`,
      ),
    ),
  previa: (ws: string, url: string) =>
    pede<{ previa: PreviaLink | null }>('GET', w(ws, `/previa?url=${encodeURIComponent(url)}`)),
  reage: (ws: string, mensagemId: string, emoji: string) =>
    pede<Mensagem>('POST', w(ws, `/mensagens/${mensagemId}/reacao`), { emoji }),
  agendaMensagem: (
    ws: string,
    conversaId: string,
    texto: string,
    quando: number,
    threadId: string | null = null,
  ) => pede<Agendada>('POST', w(ws, `/conversas/${conversaId}/agendadas`), { texto, quando, threadId }),
  agendadas: (ws: string) => pede<Agendada[]>('GET', w(ws, '/agendadas')),
  cancelaAgendada: (ws: string, id: string) => pede<Agendada>('DELETE', w(ws, `/agendadas/${id}`)),
  tentaAgendadaDeNovo: (ws: string, id: string) =>
    pede<Agendada>('POST', w(ws, `/agendadas/${id}/tentar-de-novo`)),
  vota: (ws: string, mensagemId: string, opcoes: number[]) =>
    pede<Mensagem>('POST', w(ws, `/mensagens/${mensagemId}/voto`), { opcoes }),
  escolhe: (ws: string, mensagemId: string, opcao: number) =>
    pede<{ mensagem: Mensagem; resposta: Mensagem }>('POST', w(ws, `/mensagens/${mensagemId}/escolha`), {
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
    pede<Mensagem[]>('GET', w(ws, `/conversas/${id}/mensagens${thread ? `?thread=${thread}` : ''}`)),
  envia: (
    ws: string,
    id: string,
    texto: string,
    threadId: string | null = null,
    anexos: string[] = [],
    voz?: { anexo: string; duracaoMs: number; transcricao?: string },
  ) =>
    pede<Mensagem>('POST', w(ws, `/conversas/${id}/mensagens`), {
      texto,
      threadId,
      ...(anexos.length ? { anexos } : {}),
      ...(voz ? { voz } : {}),
    }),
  anexa: async (ws: string, conversaId: string, f: File) => {
    const r = await fetch(`/api${w(ws, `/conversas/${conversaId}/anexos`)}`, {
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
  urlAnexo: (ws: string, id: string) => `/api${w(ws, `/anexos/${id}`)}`,
  voz: (ws: string) => pede<SituacaoVoz>('GET', w(ws, '/voz')),
  escolheVoz: (ws: string, corpo: { motor: MotorVoz | null; chave?: string | null }) =>
    pede<SituacaoVoz>('PUT', w(ws, '/voz'), corpo),
  baixaVoz: (ws: string, id: ModeloVozLocal) => pede<SituacaoVoz>('POST', w(ws, `/voz/local/${id}`)),
  apagaVoz: (ws: string, id: ModeloVozLocal) => pede<SituacaoVoz>('DELETE', w(ws, `/voz/local/${id}`)),
  dita: async (ws: string, wav: Uint8Array<ArrayBuffer>) => {
    const r = await fetch(`/api${w(ws, '/voz/transcreve')}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'audio/wav' },
      body: new Blob([wav], { type: 'audio/wav' }),
    })
    const d = (await r.json().catch(() => ({}))) as { texto?: string; erro?: string }
    if (!r.ok) throw new ErroApi(r.status, d.erro ?? traduz('client.transcribeFailed'))
    return d.texto ?? ''
  },
  agenda: (ws: string) => pede<SituacaoAgenda>('GET', w(ws, '/agenda')),
  ligaAgenda: (ws: string) => pede<{ url: string }>('POST', w(ws, '/agenda/google/ligar')),
  desligaAgenda: (ws: string) => pede('DELETE', w(ws, '/agenda/google')),
  reunioes: (ws: string) => pede<Reuniao[]>('GET', w(ws, '/reunioes')),
  reuniao: (ws: string, id: string) =>
    pede<{
      reuniao: Reuniao
      trechos: TrechoReuniao[]
      acoes?: AcaoDeReuniao[]
      resumos?: ResumoDeReuniao[]
    }>('GET', w(ws, `/reunioes/${id}`)),
  acoesReunioes: (ws: string) =>
    pede<(AcaoDeReuniao & { titulo: string })[]>('GET', w(ws, '/reunioes/acoes')),
  marcaAcaoReuniao: (ws: string, id: string, feita: boolean) =>
    pede<AcaoDeReuniao>('PATCH', w(ws, `/reunioes/acoes/${id}`), { feita }),
  acaoViraTarefa: (ws: string, id: string) => pede<Tarefa>('POST', w(ws, `/reunioes/acoes/${id}/tarefa`)),
  propostaNotas: (ws: string, id: string, pedido: string) =>
    pede<{ texto: string }>('POST', w(ws, `/reunioes/${id}/proposta`), { pedido }),
  corrigeNomeReuniao: (ws: string, id: string, de: string, para: string) =>
    pede<{ reuniao: Reuniao; trechos: TrechoReuniao[]; trocas: number }>(
      'POST',
      w(ws, `/reunioes/${id}/corrige`),
      {
        de,
        para,
      },
    ),
  resumoAntes: (ws: string, eventoId: string) =>
    pede<ResumoAntes | null>('GET', w(ws, `/agenda/${encodeURIComponent(eventoId)}/antes`)),
  dicionarioVoz: (ws: string) => pede<string[]>('GET', w(ws, '/voz/dicionario')),
  poeNoDicionario: (ws: string, termo: string) => pede<string[]>('POST', w(ws, '/voz/dicionario'), { termo }),
  tiraDoDicionario: (ws: string, termo: string) =>
    pede<string[]>('DELETE', w(ws, `/voz/dicionario/${encodeURIComponent(termo)}`)),
  criaReuniao: (ws: string, titulo: string, eventoId?: string) =>
    pede<Reuniao>('POST', w(ws, '/reunioes'), { titulo, ...(eventoId ? { eventoId } : {}) }),
  mudaReuniao: (ws: string, id: string, d: { titulo?: string; notas?: string; resumo?: string }) =>
    pede<Reuniao>('PATCH', w(ws, `/reunioes/${id}`), d),
  apagaReuniao: (ws: string, id: string) => pede('DELETE', w(ws, `/reunioes/${id}`)),
  terminaReuniao: (ws: string, id: string) => pede<Reuniao>('POST', w(ws, `/reunioes/${id}/termina`)),
  retranscreveReuniao: (ws: string, id: string) =>
    pede<{ ok: true }>('POST', w(ws, `/reunioes/${id}/retranscreve`)),
  resumeReuniao: (ws: string, id: string, modelo?: ModeloReuniao) =>
    pede<Reuniao>('POST', w(ws, `/reunioes/${id}/resume`), modelo ? { modelo } : {}),
  perguntaReuniao: (ws: string, reuniaoId: string | null, pergunta: string, historico: PerguntaReuniao[]) =>
    pede<PerguntaReuniao>(
      'POST',
      w(ws, reuniaoId ? `/reunioes/${reuniaoId}/pergunta` : '/reunioes/pergunta'),
      {
        pergunta,
        historico,
      },
    ),
  trechoReuniao: async (
    ws: string,
    id: string,
    t: { quem: LadoDaFala; inicio: number; fim: number; wav: Uint8Array<ArrayBuffer> },
  ) => {
    const q = `quem=${t.quem}&inicio=${Math.round(t.inicio)}&fim=${Math.round(t.fim)}`
    const r = await fetch(`/api${w(ws, `/reunioes/${id}/trechos`)}?${q}`, {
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
  lida: (ws: string, id: string) => pede('POST', w(ws, `/conversas/${id}/lida`)),
  mudaConversa: (
    ws: string,
    id: string,
    d: { nome?: string; descricao?: string; permissoes?: ExcecaoCanal[] },
  ) => pede<Conversa>('PATCH', w(ws, `/conversas/${id}`), d),
  apagaConversa: async (ws: string, id: string) => {
    const r = await pede('DELETE', w(ws, `/conversas/${id}`))
    rascunhos.apagaDaConversa(ws, id)
    return r
  },
  editaMensagem: (ws: string, id: string, texto: string) =>
    pede<Mensagem>('PATCH', w(ws, `/mensagens/${id}`), { texto }),
  refaz: (ws: string, id: string, threadId: string | null = null) =>
    pede<Execucao>('POST', w(ws, `/conversas/${id}/refazer`), { threadId }),
}
