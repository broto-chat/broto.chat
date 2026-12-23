import { binDoCodex } from '@broto/config'
import type { Agente, Id } from '@broto/tipos'
import { type OpcoesContas, provedorComContas } from '../contas'
import type { Provedor } from '../historico'
import { claudeCode } from './claudeCode'
import { codex } from './codex'

export function provedorDoCli(
  qual: 'claude-code' | 'codex',
  agente: Agente,
  o: { claudeBin: string; codexBin?: string | undefined; dataDir: string; contas?: OpcoesContas | undefined },
  aoUsarConta?: (contaId: Id) => void,
): Provedor {
  const bin =
    qual === 'codex' ? binDoCodex({ CODEX_BIN: o.codexBin ?? 'codex', DATA_DIR: o.dataDir }) : o.claudeBin
  const cria = (c: { chave?: string; pasta?: string | undefined } = {}) =>
    qual === 'codex'
      ? codex(bin, { ...(c.pasta ? { pasta: c.pasta } : {}), ...(c.chave ? { chave: c.chave } : {}) })
      : claudeCode(bin, c.pasta ? { pasta: c.pasta } : {})
  if (!o.contas) return cria()
  return provedorComContas(
    agente,
    o.contas,
    (c) => cria(c),
    () => cria(),
    aoUsarConta,
  )
}

export function textoDoCli(agente: Agente, comMaquina: boolean): string {
  if (agente.provedor === 'claude-code')
    return `Terminal commands (git, gh, npm, scripts) you run with broto's rodar_comando tool, and long servers or builds with processo_iniciar: they ${comMaquina ? 'run on your computer, ' : ''}carry the team's GitHub and, when they ask for an OK, the request appears in the conversation. Your own terminal is turned off. broto's tools (screen, browser, vault, tasks, colleagues) appear to you with the prefix mcp__broto__, like mcp__broto__tela_ver: use them before saying you cannot.${comMaquina ? ' Files also go through broto tools, because they are on your computer: buscar_no_codigo and achar_arquivos to find, ler_arquivo (in chunks, with de_linha) to read, editar_arquivo to change a section and escrever_arquivo to create or replace a whole file.' : ''}`
  if (agente.provedor === 'codex')
    return `broto's tools (rodar_comando, processo_iniciar, screen, browser, vault, tasks, colleagues) come from the broto MCP server: use them before saying you cannot. Commands that need the team's GitHub or someone's OK go through rodar_comando, and the OK request appears in the conversation.${comMaquina ? " Your files and commands are on your computer: use broto's buscar_no_codigo, achar_arquivos, ler_arquivo, editar_arquivo, escrever_arquivo and rodar_comando. Your own terminal here is read-only." : ''}`
  return ''
}
