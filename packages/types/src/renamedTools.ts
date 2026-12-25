export const RENAMED_TOOLS: Readonly<Record<string, string>> = {
  listar_arquivos: 'list_files',
  ver_imagem: 'view_image',
  escrever_arquivo: 'write_file',
  entregar: 'deliver',
  ler_arquivo: 'read_file',
  buscar_no_codigo: 'search_code',
  achar_arquivos: 'find_files',
  editar_arquivo: 'edit_file',
}

export const RENAMED_GROUPS: Readonly<Record<string, string>> = {
  arquivos: 'files',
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
