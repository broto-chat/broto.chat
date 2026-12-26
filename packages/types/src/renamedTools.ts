export const RENAMED_TOOLS: Readonly<Record<string, string>> = {
  listar_arquivos: 'list_files',
  ver_imagem: 'view_image',
  escrever_arquivo: 'write_file',
  entregar: 'deliver',
  ler_arquivo: 'read_file',
  buscar_no_codigo: 'search_code',
  achar_arquivos: 'find_files',
  editar_arquivo: 'edit_file',
  rodar_comando: 'run_command',
  reservar_adr: 'reserve_adr',
  verificar_projeto: 'check_project',
  verificar_pr: 'verify_pr',
  preparar_copia: 'prepare_copy',
  remover_copia: 'remove_copy',
  adicionar_regra: 'add_rule',
  explorar_app: 'explore_app',
  processo_iniciar: 'process_start',
  processo_ver: 'process_view',
  processo_parar: 'process_stop',
  abrir_pagina: 'open_page',
  buscar_na_web: 'search_web',
  mostrar_imagens: 'show_images',
  chamar_api: 'call_api',
  buscar_cerebro: 'search_brain',
  ler_nota: 'read_note',
  escrever_nota: 'write_note',
  criar_tarefa: 'create_task',
  comentar_tarefa: 'comment_task',
  ver_quadro: 'view_board',
  ler_tarefa: 'read_task',
  mover_tarefa: 'move_task',
  planejar: 'plan',
  marcar_item: 'check_item',
  anexar_prova: 'attach_proof',
  registrar_progresso: 'log_progress',
  agendar_retorno: 'schedule_return',
  voltar_quando: 'return_when',
  ver_vigias: 'view_watchers',
  cancelar_vigia: 'cancel_watcher',
  trabalhar_em_segundo_plano: 'work_in_background',
  ver_trabalhos: 'view_jobs',
  parar_trabalho: 'stop_job',
  buscar_na_conversa: 'search_conversation',
  chamar_agente: 'call_agent',
  falar: 'say',
  avisar_agora: 'notify_now',
  perguntar: 'ask',
  reagir: 'react',
  abrir_enquete: 'open_poll',
  oferecer_escolhas: 'offer_choices',
  memorizar: 'memorize',
  buscar_memoria: 'search_memory',
  usar_habilidade: 'use_skill',
  salvar_habilidade: 'save_skill',
  tela_ver: 'screen_view',
  tela_clicar: 'screen_click',
  tela_digitar: 'screen_type',
  tela_tecla: 'screen_key',
  tela_rolar: 'screen_scroll',
  navegador_abrir: 'browser_open',
  navegador_ler: 'browser_read',
  navegador_clicar: 'browser_click',
  navegador_preencher: 'browser_fill',
  navegador_reiniciar: 'browser_restart',
  navegador_baixados: 'browser_downloads',
  entregar_baixado: 'deliver_downloaded',
  pedir_ajuda_na_tela: 'ask_help_on_screen',
  cofre_listar: 'vault_list',
  cofre_digitar: 'vault_type',
  banco_consultar: 'query_database',
  cofre_pedir: 'vault_request',
  ver_time: 'view_team',
  ver_agente: 'view_agent',
  historico_de_mudancas: 'change_history',
  criar_agente: 'create_agent',
  alterar_agente: 'update_agent',
  alterar_ajustes: 'update_settings',
  agendar_rotina_para: 'schedule_routine_for',
  ver_acessos: 'view_access',
  gerir_pessoas: 'manage_people',
  gerir_cargos: 'manage_roles',
  gerir_setores: 'manage_departments',
  gerir_canais: 'manage_channels',
  gerir_cofre: 'manage_vault',
  gerir_apps: 'manage_apps',
  gerir_maquinas: 'manage_machines',
  propor_time: 'propose_team',
  propor_mudancas: 'propose_changes',
  mandar_fazer: 'delegate_work',
  decidir_zeladoria: 'decide_housekeeping',
  buscar_ferramentas: 'search_tools',
  usar_ferramenta: 'use_tool',
  ver_workspaces: 'view_workspaces',
  conversar: 'converse',
  ler_conversa: 'read_conversation',
  decidir_aprovacao: 'decide_approval',
  decidir_proposta: 'decide_proposal',
}

export const RENAMED_GROUPS: Readonly<Record<string, string>> = {
  arquivos: 'files',
  comandos: 'commands',
  tarefas: 'tasks',
  conversas: 'conversations',
  memoria: 'memory',
  computador: 'computer',
  cofre: 'vault',
  gestao: 'management',
  zeladoria: 'housekeeping',
}

const RULE_PREFIX = 'ferramenta:'

export function normalizersOf(
  toolNames: Readonly<Record<string, string>>,
  groupNames: Readonly<Record<string, string>>,
) {
  const tools = new Map(Object.entries(toolNames))
  const groups = new Map(Object.entries(groupNames))
  const englishTool = (name: string): string => tools.get(name) ?? name
  const englishGroup = (id: string): string => groups.get(id) ?? id
  const englishRuleTarget = <T extends string>(target: T): T =>
    (target.startsWith(RULE_PREFIX)
      ? `${RULE_PREFIX}${englishTool(target.slice(RULE_PREFIX.length))}`
      : target) as T
  return {
    englishTool,
    englishGroup,
    englishRuleTarget,
    englishToolList: (list: readonly string[]): string[] => [...new Set(list.map(englishTool))],
    englishGroupKeys: <T>(record: Record<string, T>): Record<string, T> => {
      const out: Record<string, T> = {}
      for (const [key, value] of Object.entries(record)) {
        const fresh = englishGroup(key)
        if (fresh !== key && Object.hasOwn(record, fresh)) continue
        out[fresh] = value
      }
      return out
    },
    englishRules: <R extends { alvo: string }>(rules: readonly R[]): R[] =>
      rules.map((r) => ({ ...r, alvo: englishRuleTarget(r.alvo) })),
  }
}

export const {
  englishTool,
  englishGroup,
  englishRuleTarget,
  englishToolList,
  englishGroupKeys,
  englishRules,
} = normalizersOf(RENAMED_TOOLS, RENAMED_GROUPS)
