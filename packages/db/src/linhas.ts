import { createHash } from 'node:crypto'
import {
  ACESSOS_PADRAO,
  type AcaoDeReuniao,
  type Agente,
  AJUSTES_PADRAO,
  type AjustesWorkspace,
  type Aprovacao,
  type AudioDeReuniao,
  type CargoTime,
  type ComentarioTarefa,
  type Conexao,
  type ContaIa,
  type Conversa,
  type Delegacao,
  type Efeito,
  type Entrega,
  type EstadoAgente,
  type EstadoContaIa,
  type EstadoDelegacao,
  type EstadoExecucao,
  type EstadoTarefa,
  type Evento,
  type EventoEntrada,
  type ExcecaoCanal,
  type Execucao,
  type Habilidade,
  type Id,
  type Integracao,
  type ItemCofre,
  type ItemGestao,
  type ItemPlano,
  type LadoDaFala,
  LIMITES_PADRAO,
  type LugarDecisao,
  type Maquina,
  type Memoria,
  type Mensagem,
  type MensagemAgendada,
  type MetodoDecisao,
  type ModoResposta,
  type Mudanca,
  type PaginaWiki,
  type Parte,
  type Passo,
  type Permissao,
  type Prioridade,
  type Proposta,
  type ProvaTarefa,
  type Provedor,
  politicaDe,
  politicaWorkspaceDe,
  QUEM_FALA_PADRAO,
  type QuemFala,
  type RegistroProgresso,
  type Reuniao,
  type Rotina,
  type RuntimeLocal,
  type Setor,
  SSO_PADRAO,
  type Tarefa,
  type TrechoReuniao,
  type UsoDeConexao,
  type Vigia,
  type Workspace,
} from '@broto/tipos'

export type Linha = Record<string, unknown>

export function novoId(): Id {
  const t = Date.now().toString(36).padStart(9, '0')
  const r = crypto.getRandomValues(new Uint8Array(6))
  return t + Array.from(r, (b) => (b % 36).toString(36)).join('')
}

export const ORDEM_DA_FILA = `CASE
  WHEN e.conversa_id IS NOT NULL AND e.tarefa_id IS NULL AND e.rotina_id IS NULL AND e.segundo_plano = 0 THEN 0
  WHEN e.tarefa_id IS NOT NULL THEN 1
  ELSE 2 END, e.criado_em`
export const json = <T>(v: unknown, padrao: T): T => {
  if (typeof v !== 'string' || v === '') return padrao
  try {
    return JSON.parse(v) as T
  } catch {
    return padrao
  }
}
export const s = (v: unknown) => (v == null ? '' : String(v))
export const n = (v: unknown) => (v == null ? 0 : Number(v))
export const ou = <T>(v: unknown) => (v == null ? null : (v as T))

export const paraWorkspace = (l: Linha): Workspace => ({
  id: s(l.id),
  nome: s(l.nome),
  criadoEm: n(l.criado_em),
  ajustes: (() => {
    const cru = json<Partial<AjustesWorkspace> & { aprovacoes?: 'arriscado' | 'escrita' | 'nada' }>(
      l.ajustes,
      {},
    )
    const { aprovacoes: antigo, ...resto } = cru
    const a = { ...AJUSTES_PADRAO, ...resto }
    return {
      ...a,
      limites: { ...LIMITES_PADRAO, ...a.limites },
      autonomia: politicaWorkspaceDe(cru.autonomia, antigo),
      sso: { ...SSO_PADRAO, ...(cru.sso ?? {}) },
    }
  })(),
})

export const paraSetor = (l: Linha): Setor => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  nome: s(l.nome),
  cor: s(l.cor),
  responsavelId: ou(l.responsavel_id),
  substitutoId: ou(l.substituto_id),
  supervisorId: ou(l.supervisor_id),
  autonomia: politicaDe(json(l.autonomia, null)),
  ordem: n(l.ordem),
  criadoEm: n(l.criado_em),
})

export const paraCargoTime = (l: Linha): CargoTime => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  nome: s(l.nome),
  cor: s(l.cor),
  descricao: s(l.descricao),
  permissoes: json<Permissao[]>(l.permissoes, []),
  criadoEm: n(l.criado_em),
})

export const paraAgente = (l: Linha): Agente => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  nome: s(l.nome),
  funcao: s(l.funcao),
  cor: s(l.cor),
  expressao: s(l.expressao) || 'neutre',
  instrucoes: s(l.instrucoes),
  provedor: s(l.provedor) as Agente['provedor'],
  modelo: s(l.modelo),
  esforco: s(l.esforco) as Agente['esforco'],
  reserva: json<Agente['reserva']>(l.reserva, null),
  acessos: { ...ACESSOS_PADRAO, ...json(l.acessos, {}) },
  sempreAprovado: json(l.sempre_aprovado, []),
  autonomia: politicaDe(json(l.autonomia, null)),
  estado: s(l.estado) as EstadoAgente,
  estadoDesde: n(l.estado_desde),
  atividade: s(l.atividade),
  responsavelId: ou(l.responsavel_id),
  setorId: ou(l.setor_id),
  respondeA: ou(l.responde_a),
  quemFala: { ...QUEM_FALA_PADRAO, ...json<Partial<QuemFala>>(l.quem_fala, {}) },
  criadoPor: ou(l.criado_por),
  maquinaId: ou(l.maquina_id),
  pausado: Boolean(l.pausado),
  somenteLocal: Boolean(l.somente_local),
  modeloReserva: json<Agente['modeloReserva']>(l.modelo_reserva, []),
  contaIaId: ou(l.conta_ia_id),
  politicaTroca: (l.politica_troca as Agente['politicaTroca']) ?? 'perguntar',
  limiteMensal: l.limite_mensal === null || l.limite_mensal === undefined ? null : Number(l.limite_mensal),
  limiteExecucoes:
    l.limite_execucoes === null || l.limite_execucoes === undefined ? null : Number(l.limite_execucoes),
  sitesLiberados: json<string[] | null>(l.sites_liberados, null),
  chapeu: s(l.chapeu) || 'nenhum',
  arquivado: Boolean(l.arquivado),
  criadoEm: n(l.criado_em),
})

export const paraConversa = (l: Linha): Conversa => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  tipo: s(l.tipo) as Conversa['tipo'],
  nome: s(l.nome),
  descricao: s(l.descricao),
  agenteId: ou(l.agente_id),
  permissoes: json<ExcecaoCanal[]>(l.permissoes, []),
  arquivada: Boolean(l.arquivada),
  ...(l.rapida ? { rapida: true } : {}),
  respostas: json<Record<Id, ModoResposta>>(l.respostas, {}),
  criadoEm: n(l.criado_em),
  ...(l.nao_lidas !== undefined ? { naoLidas: n(l.nao_lidas) } : {}),
  ...(l.ultima_em !== undefined ? { ultimaEm: n(l.ultima_em) } : {}),
  ...(l.previa_texto !== undefined
    ? {
        previa:
          l.previa_texto === null
            ? null
            : {
                texto: s(l.previa_texto).slice(0, 160),
                autorTipo: s(l.previa_autor_tipo) as Mensagem['autorTipo'],
                autorId: ou(l.previa_autor_id),
              },
      }
    : {}),
})

export const paraMensagem = (l: Linha): Mensagem => ({
  id: s(l.id),
  conversaId: s(l.conversa_id),
  threadId: ou(l.thread_id),
  autorTipo: s(l.autor_tipo) as Mensagem['autorTipo'],
  autorId: ou(l.autor_id),
  texto: s(l.texto),
  partes: json<Parte[]>(l.partes, []),
  execucaoId: ou(l.execucao_id),
  criadoEm: n(l.criado_em),
  ...(l.respostas !== undefined ? { respostas: n(l.respostas) } : {}),
})

export const paraReuniao = (l: Linha): Reuniao => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  pessoaId: s(l.pessoa_id),
  titulo: s(l.titulo),
  inicio: n(l.inicio),
  fim: l.fim === null || l.fim === undefined ? null : n(l.fim),
  estado: s(l.estado) as Reuniao['estado'],
  notas: s(l.notas),
  notasInicio: s(l.notas_inicio),
  serie: ou(l.serie),
  resumo: ou(l.resumo),
  modelo: (ou(l.modelo) ?? 'geral') as Reuniao['modelo'],
  erro: ou(l.erro),
  evento: json<Reuniao['evento']>(l.evento, null),
  criadaEm: n(l.criada_em),
})

export const paraTrecho = (l: Linha): TrechoReuniao => ({
  id: s(l.id),
  reuniaoId: s(l.reuniao_id),
  quem: s(l.quem) as LadoDaFala,
  inicioMs: n(l.inicio_ms),
  fimMs: n(l.fim_ms),
  texto: s(l.texto),
})

export const paraAgendada = (l: Linha): MensagemAgendada => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  conversaId: s(l.conversa_id),
  threadId: ou(l.thread_id),
  pessoaId: s(l.pessoa_id),
  texto: s(l.texto),
  quando: n(l.quando),
  estado: s(l.estado) as MensagemAgendada['estado'],
  motivo: ou(l.motivo),
  mensagemId: ou(l.mensagem_id),
  criadoEm: n(l.criado_em),
  enviadaEm: l.enviada_em === null || l.enviada_em === undefined ? null : n(l.enviada_em),
})

export const paraExecucao = (l: Linha): Execucao => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  agenteId: s(l.agente_id),
  conversaId: ou(l.conversa_id),
  threadId: ou(l.thread_id),
  tarefaId: ou(l.tarefa_id),
  rotinaId: ou(l.rotina_id),
  pessoaId: ou(l.pessoa_id),
  pedido: s(l.pedido),
  titulo: s(l.titulo),
  estado: s(l.estado) as EstadoExecucao,
  passos: json<Passo[]>(l.passos, []),
  tokensEntrada: n(l.tokens_entrada),
  tokensSaida: n(l.tokens_saida),
  erro: ou(l.erro),
  delegacaoId: ou(l.delegacao_id),
  tentativas: n(l.tentativas),
  tentarEm: ou(l.tentar_em),
  provedor: ou(l.provedor) as Provedor | null,
  modelo: ou(l.modelo),
  contaId: ou(l.conta_id),
  ...(n(l.segundo_plano) ? { segundoPlano: true } : {}),
  criadoEm: n(l.criado_em),
  atualizadoEm: n(l.atualizado_em),
})

export const paraEventoEntrada = (l: Linha): EventoEntrada => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  agenteId: s(l.agente_id),
  tipo: s(l.tipo) as EventoEntrada['tipo'],
  chave: ou(l.chave),
  conversaId: ou(l.conversa_id),
  threadId: ou(l.thread_id),
  pessoaId: ou(l.pessoa_id),
  tarefaId: ou(l.tarefa_id),
  rotinaId: ou(l.rotina_id),
  texto: s(l.texto),
  titulo: s(l.titulo),
  estado: s(l.estado) as EventoEntrada['estado'],
  execucaoId: ou(l.execucao_id),
  prontoEm: n(l.pronto_em),
  criadoEm: n(l.criado_em),
})

export const paraDelegacao = (l: Linha): Delegacao => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  deAgenteId: s(l.de_agente_id),
  paraAgenteId: s(l.para_agente_id),
  origemExecucaoId: s(l.origem_execucao_id),
  chamadaId: s(l.chamada_id),
  execucaoId: ou(l.execucao_id),
  conversaId: ou(l.conversa_id),
  pedido: s(l.pedido),
  contexto: s(l.contexto),
  espera: Boolean(l.espera),
  estado: s(l.estado) as EstadoDelegacao,
  resultado: s(l.resultado),
  erro: ou(l.erro),
  profundidade: n(l.profundidade),
  cadeia: json<Id[]>(l.cadeia, []),
  prazoEm: n(l.prazo_em),
  criadoEm: n(l.criado_em),
  atualizadoEm: n(l.atualizado_em),
})

export function versaoDaAprovacao(l: Linha) {
  return createHash('sha256')
    .update(
      JSON.stringify([
        s(l.ferramenta),
        s(l.argumentos),
        s(l.titulo),
        s(l.resumo),
        s(l.risco),
        Boolean(l.irreversivel),
      ]),
    )
    .digest('hex')
    .slice(0, 16)
}

export const paraAprovacao = (l: Linha): Aprovacao & { chamadaId: string } => ({
  id: s(l.id),
  versao: versaoDaAprovacao(l),
  workspaceId: s(l.workspace_id),
  execucaoId: s(l.execucao_id),
  agenteId: s(l.agente_id),
  conversaId: ou(l.conversa_id),
  ferramenta: s(l.ferramenta),
  argumentos: json(l.argumentos, {}),
  chamadaId: s(l.chamada_id),
  titulo: s(l.titulo),
  resumo: s(l.resumo),
  risco: s(l.risco) as Aprovacao['risco'],
  motivo: s(l.motivo),
  liberavel: l.liberavel === undefined ? true : Boolean(l.liberavel),
  irreversivel: Boolean(l.irreversivel),
  decididaMetodo: l.decidida_metodo ? (s(l.decidida_metodo) as MetodoDecisao) : null,
  segurouMs: l.segurou_ms == null ? null : Number(l.segurou_ms),
  estado: s(l.estado) as Aprovacao['estado'],
  decididaPor: ou(l.decidida_por),
  decididaEm: ou(l.decidida_em),
  decididaOnde: l.decidida_onde ? (s(l.decidida_onde) as LugarDecisao) : null,
  expiradaEm: l.estado === 'expirada' && l.decidida_em != null ? n(l.decidida_em) : null,
  resposta: ou(l.resposta),
  criadoEm: n(l.criado_em),
})

export const paraMudanca = (l: Linha): Mudanca => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  alvoTipo: s(l.alvo_tipo) as Mudanca['alvoTipo'],
  alvoId: s(l.alvo_id),
  alvoNome: s(l.alvo_nome),
  acao: s(l.acao) as Mudanca['acao'],
  antes: l.antes == null ? null : json<Record<string, unknown>>(l.antes, {}),
  depois: json<Record<string, unknown>>(l.depois, {}),
  autorTipo: s(l.autor_tipo) as Mudanca['autorTipo'],
  autorId: ou(l.autor_id),
  emNomeDe: ou(l.em_nome_de),
  execucaoId: ou(l.execucao_id),
  propostaId: ou(l.proposta_id),
  motivo: s(l.motivo),
  desfeitaEm: l.desfeita_em == null ? null : n(l.desfeita_em),
  desfeitaPor: ou(l.desfeita_por),
  criadoEm: n(l.criado_em),
})

export const paraProposta = (l: Linha): Proposta => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  agenteId: s(l.agente_id),
  execucaoId: ou(l.execucao_id),
  conversaId: ou(l.conversa_id),
  titulo: s(l.titulo),
  porque: s(l.porque),
  itens: json<ItemGestao[]>(l.itens, []),
  estado: s(l.estado) as Proposta['estado'],
  decididaPor: ou(l.decidida_por),
  decididaEm: l.decidida_em == null ? null : n(l.decidida_em),
  erro: ou(l.erro),
  criadoEm: n(l.criado_em),
})

export const paraEfeito = (l: Linha): Efeito => ({
  id: s(l.id),
  execucaoId: s(l.execucao_id),
  chamadaId: s(l.chamada_id),
  ferramenta: s(l.ferramenta),
  estado: s(l.estado) as Efeito['estado'],
  resultado: s(l.resultado),
  criadoEm: n(l.criado_em),
  atualizadoEm: n(l.atualizado_em),
})

export const DIA_MS = 86_400_000

export const paraUsoDeConexao = (l: Linha): UsoDeConexao => ({
  id: s(l.id),
  conexaoId: s(l.conexao_id),
  ferramenta: s(l.ferramenta),
  titulo: s(l.titulo),
  agenteId: s(l.agente_id),
  execucaoId: s(l.execucao_id),
  conversaId: l.conversa_id == null ? null : s(l.conversa_id),
  nivel: s(l.nivel) === 'escrever' ? 'escrever' : 'ler',
  ok: n(l.ok) === 1,
  erro: l.erro == null ? null : s(l.erro),
  duracaoMs: n(l.duracao_ms),
  em: n(l.em),
})

export const paraAcao = (l: Linha): AcaoDeReuniao => ({
  id: s(l.id),
  reuniaoId: s(l.reuniao_id),
  texto: s(l.texto),
  dono: l.dono == null ? null : s(l.dono),
  prazo: l.prazo == null ? null : s(l.prazo),
  feita: n(l.feita) === 1,
  tarefaId: l.tarefa_id == null ? null : s(l.tarefa_id),
  criadaEm: n(l.criada_em),
})

export const paraAudioDeReuniao = (l: Linha): AudioDeReuniao => ({
  id: s(l.id),
  reuniaoId: s(l.reuniao_id),
  quem: s(l.quem) === 'eu' ? 'eu' : 'outros',
  inicioMs: n(l.inicio_ms),
  fimMs: n(l.fim_ms),
  tipo: s(l.tipo),
  estado: s(l.estado) as AudioDeReuniao['estado'],
  tentativas: n(l.tentativas),
  erro: l.erro == null ? null : s(l.erro),
  criadoEm: n(l.criado_em),
})

export const paraTarefa = (l: Linha): Tarefa => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  numero: n(l.numero),
  titulo: s(l.titulo),
  descricao: s(l.descricao),
  estado: s(l.estado) as EstadoTarefa,
  agenteId: ou(l.agente_id),
  criadaPor: ou(l.criada_por),
  conversaId: ou(l.conversa_id),
  prazo: l.prazo === null || l.prazo === undefined ? null : n(l.prazo),
  prioridade: (s(l.prioridade) || 'normal') as Prioridade,
  arquivada: Boolean(l.arquivada),
  comentarios: json<ComentarioTarefa[]>(l.comentarios, []),
  plano: json<ItemPlano[]>(l.plano, []),
  progresso: json<RegistroProgresso[]>(l.progresso, []),
  provas: json<ProvaTarefa[]>(l.provas, []),
  continuar: l.continuar === undefined ? true : Boolean(l.continuar),
  voltas: l.voltas === undefined ? 0 : n(l.voltas),
  criadoEm: n(l.criado_em),
  atualizadoEm: n(l.atualizado_em),
})

export const hashDoGatilho = (token: string) => createHash('sha256').update(token).digest('hex')

export const paraRotina = (l: Linha): Rotina => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  agenteId: s(l.agente_id),
  nome: s(l.nome),
  quando: s(l.quando),
  instrucao: s(l.instrucao),
  conversaId: ou(l.conversa_id),
  ativa: Boolean(l.ativa),
  proximaEm: ou(l.proxima_em),
  ultimaEm: ou(l.ultima_em),
  ultimoEstado: ou(l.ultimo_estado),
  gatilho: (s(l.gatilho) || 'agenda') as Rotina['gatilho'],
  token: null,
  temEndereco: ou(l.token_hash) !== null,
  criadoEm: n(l.criado_em),
})

export const paraEntrega = (l: Linha): Entrega => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  agenteId: s(l.agente_id),
  execucaoId: ou(l.execucao_id),
  titulo: s(l.titulo),
  formato: s(l.formato),
  caminho: s(l.caminho),
  tamanho: n(l.tamanho),
  fixada: Boolean(l.fixada),
  criadoEm: n(l.criado_em),
})

export const paraConexao = (l: Linha): Conexao => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  app: s(l.app),
  nome: s(l.nome),
  slug: s(l.slug),
  transporte: s(l.transporte) as Conexao['transporte'],
  url: s(l.url),
  args: json(l.args, []),
  autenticacao: s(l.autenticacao) as Conexao['autenticacao'],
  estado: s(l.estado) as Conexao['estado'],
  erro: ou(l.erro),
  ferramentas: json(l.ferramentas, []),
  cabecalhos: json(l.cabecalhos, []),
  criadoEm: n(l.criado_em),
  atualizadoEm: n(l.atualizado_em),
})

export const paraMemoria = (l: Linha): Memoria => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  agenteId: s(l.agente_id),
  texto: s(l.texto),
  origem: s(l.origem) as Memoria['origem'],
  estado: s(l.estado) as Memoria['estado'],
  criadoEm: n(l.criado_em),
})

export const paraHabilidade = (l: Linha): Habilidade => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  agenteId: ou(l.agente_id),
  nome: s(l.nome),
  titulo: s(l.titulo),
  descricao: s(l.descricao),
  instrucao: s(l.instrucao),
  estado: s(l.estado) === 'proposta' ? 'proposta' : 'ativa',
  versao: n(l.versao) || 1,
  usos: n(l.usos),
  criadoEm: n(l.criado_em),
  atualizadoEm: n(l.atualizado_em),
})

export const paraPagina = (l: Linha): PaginaWiki => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  slug: s(l.slug),
  titulo: s(l.titulo),
  corpo: s(l.corpo),
  autorTipo: s(l.autor_tipo) as PaginaWiki['autorTipo'],
  autorId: ou(l.autor_id),
  editorTipo: s(l.editor_tipo) as PaginaWiki['editorTipo'],
  editorId: ou(l.editor_id),
  fixada: Boolean(l.fixada),
  sempre: Boolean(l.sempre),
  tipo: s(l.tipo) || 'nota',
  resumo: s(l.resumo),
  tags: json<string[]>(l.tags, []),
  setorId: ou(l.setor_id),
  estado: (s(l.estado) || 'ativa') as PaginaWiki['estado'],
  revisadaEm: n(l.revisada_em),
  proposta: json<PaginaWiki['proposta']>(l.proposta, null),
  criadoEm: n(l.criado_em),
  atualizadoEm: n(l.atualizado_em),
})

export const paraMaquina = (l: Linha): Maquina => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  nome: s(l.nome),
  tipo: s(l.tipo) as Maquina['tipo'],
  estado: s(l.estado) as Maquina['estado'],
  sistema: json<Maquina['sistema']>(l.sistema, null),
  ultimoSinal: l.ultimo_sinal === null ? null : n(l.ultimo_sinal),
  saiuSemAviso: n(l.saiu_sem_aviso) === 1,
  erro: ou(l.erro),
  nuvem: json<Maquina['nuvem']>(l.nuvem, null),
  criadoEm: n(l.criado_em),
})

export const paraIntegracao = (l: Linha): Integracao => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  nome: s(l.nome),
  descricao: s(l.descricao),
  canais: json(l.canais, []),
  prefixo: s(l.prefixo),
  criadoPor: ou(l.criado_por),
  criadoEm: n(l.criado_em),
  usadaEm: l.usada_em == null ? null : n(l.usada_em),
  revogadaEm: l.revogada_em == null ? null : n(l.revogada_em),
})

export const paraContaIa = (l: Linha): ContaIa => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  provedor: s(l.provedor) as ContaIa['provedor'],
  apelido: s(l.apelido),
  email: s(l.email),
  plano: s(l.plano),
  ordem: n(l.ordem),
  estado: s(l.estado) as EstadoContaIa,
  limiteAte: l.limite_ate == null ? null : n(l.limite_ate),
  ultimos4: s(l.ultimos4),
  ...(s(l.endereco_base)
    ? { runtime: s(l.runtime) as RuntimeLocal | '', enderecoBase: s(l.endereco_base), modelo: s(l.modelo) }
    : {}),
  criadoPor: l.criado_por == null ? null : s(l.criado_por),
  criadoEm: n(l.criado_em),
  atualizadoEm: n(l.atualizado_em),
  removidaEm: l.removida_em == null ? null : n(l.removida_em),
  motivo: l.motivo == null ? null : s(l.motivo),
})

export const paraItemCofre = (l: Linha): ItemCofre => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  tipo: s(l.tipo) as ItemCofre['tipo'],
  nome: s(l.nome),
  site: s(l.site),
  usuario: s(l.usuario),
  descricao: s(l.descricao),
  agentes: json<string[] | null>(l.agentes, null),
  criadoPor: ou(l.criado_por),
  criadoEm: n(l.criado_em),
  atualizadoEm: n(l.atualizado_em),
  usadoEm: l.usado_em === null ? null : n(l.usado_em),
  expiraEm: l.expira_em === null || l.expira_em === undefined ? null : n(l.expira_em),
})

export const paraEvento = (l: Linha): Evento => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  tipo: s(l.tipo),
  atorTipo: s(l.ator_tipo) as Evento['atorTipo'],
  atorId: ou(l.ator_id),
  iniciador: (ou(l.iniciador) ?? 'nao_registrado') as Evento['iniciador'],
  iniciadorId: ou(l.iniciador_id),
  resumo: s(l.resumo),
  dados: json(l.dados, {}),
  criadoEm: n(l.criado_em),
})

export const paraVigia = (l: Record<string, unknown>): Vigia => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  agenteId: s(l.agente_id),
  conversaId: ou(l.conversa_id),
  threadId: ou(l.thread_id),
  pessoaId: ou(l.pessoa_id),
  tipo: s(l.tipo) as Vigia['tipo'],
  alvo: json<Record<string, unknown>>(l.alvo, {}),
  motivo: s(l.motivo),
  estado: s(l.estado) as Vigia['estado'],
  proximaEm: n(l.proxima_em),
  expiraEm: n(l.expira_em),
  criadoEm: n(l.criado_em),
  disparouEm: l.disparou_em == null ? null : n(l.disparou_em),
})
