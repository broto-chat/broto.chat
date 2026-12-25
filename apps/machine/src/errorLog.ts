import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describeError } from '@broto/types'

export const ARQUIVO_DE_ERROS = 'erros.jsonl'

export function writeError(raiz: string, onde: string, erro: unknown, maximo = 200): void {
  const arquivo = join(raiz, ARQUIVO_DE_ERROS)
  const linha = JSON.stringify({
    ts: new Date().toISOString(),
    nivel: 'error',
    origem: 'maquina',
    onde,
    erro: describeError(erro),
  })
  try {
    appendFileSync(arquivo, `${linha}\n`, { mode: 0o600 })
    const todas = readFileSync(arquivo, 'utf8').trimEnd().split('\n')
    if (todas.length > maximo) writeFileSync(arquivo, `${todas.slice(-maximo).join('\n')}\n`, { mode: 0o600 })
  } catch {}
}
