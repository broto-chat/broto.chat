import { codexBin, serverOnlyVariables } from '@broto/config'
import type { AccountWindow, Agent, Id } from '@broto/types'
import { AccountError } from '../accountError'
import { type AccountOptions, providerWithAccounts } from '../accounts'
import type { Provider } from '../history'
import { claudeCode } from './claudeCode'
import { codex } from './codex'

export function cliProvider(
  which: 'claude-code' | 'codex',
  agent: Agent,
  o: {
    claudeBin: string
    codexBin?: string | undefined
    dataDir: string
    contas?: AccountOptions | undefined
  },
  machineLogin: boolean,
  onUseAccount?: (accountId: Id, from?: string) => void,
): Provider {
  const bin =
    which === 'codex' ? codexBin({ CODEX_BIN: o.codexBin ?? 'codex', DATA_DIR: o.dataDir }) : o.claudeBin
  const withheld = machineLogin ? [] : serverOnlyVariables()
  const create = (c: { id?: Id; chave?: string; pasta?: string | undefined } = {}) => {
    const { id } = c
    const onWindows = id ? (w: AccountWindow[]) => o.contas?.contaUso?.(id, w) : undefined
    return which === 'codex'
      ? codex(bin, {
          withheld,
          ...(c.pasta ? { pasta: c.pasta } : {}),
          ...(c.chave ? { chave: c.chave } : {}),
        })
      : claudeCode(bin, { withheld, onWindows, ...(c.pasta ? { pasta: c.pasta } : {}) })
  }
  const onMachine = (): Provider => {
    if (machineLogin) return create()
    const name = which === 'codex' ? 'Codex' : 'Claude'
    return {
      responde: async () => {
        throw new AccountError('sem_conta', name, 'the server login belongs to the server owner')
      },
    }
  }
  if (!o.contas) return onMachine()
  return providerWithAccounts(agent, o.contas, (c) => create(c), onMachine, onUseAccount)
}

export function cliText(agent: Agent, withMachine: boolean): string {
  if (agent.provedor === 'claude-code')
    return `Terminal commands (git, gh, npm, scripts) you run with broto's rodar_comando tool, and long servers or builds with processo_iniciar: they ${withMachine ? 'run on your computer, ' : ''}carry the team's GitHub and, when they ask for an OK, the request appears in the conversation. Your own terminal is turned off. broto's tools (screen, browser, vault, tasks, colleagues) appear to you with the prefix mcp__broto__, like mcp__broto__tela_ver: use them before saying you cannot.${withMachine ? ' Files also go through broto tools, because they are on your computer: buscar_no_codigo and achar_arquivos to find, ler_arquivo (in chunks, with de_linha) to read, editar_arquivo to change a section and escrever_arquivo to create or replace a whole file.' : ' To read a DOCX, XLSX, PPTX or ZIP, use mcp__broto__ler_arquivo.'}`
  if (agent.provedor === 'codex')
    return `broto's tools (rodar_comando, processo_iniciar, screen, browser, vault, tasks, colleagues) come from the broto MCP server: use them before saying you cannot. Commands that need the team's GitHub or someone's OK go through rodar_comando, and the OK request appears in the conversation.${withMachine ? " Your files and commands are on your computer: use broto's buscar_no_codigo, achar_arquivos, ler_arquivo, editar_arquivo, escrever_arquivo and rodar_comando. Your own terminal here is read-only." : " To read a DOCX, XLSX, PPTX or ZIP, use broto's ler_arquivo."}`
  return ''
}
