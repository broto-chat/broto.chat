import { existsSync } from 'node:fs'
import { join } from 'node:path'

export const codexFolder = (dataDir: string) => join(dataDir, 'ferramentas', 'codex')

export const installedCodexBin = (dataDir: string) =>
  join(codexFolder(dataDir), process.platform === 'win32' ? 'codex.cmd' : join('bin', 'codex'))

export function codexBin(o: { CODEX_BIN: string; DATA_DIR: string }): string {
  if (o.CODEX_BIN !== 'codex' || Bun.which('codex')) return o.CODEX_BIN
  const installed = installedCodexBin(o.DATA_DIR)
  return existsSync(installed) ? installed : o.CODEX_BIN
}

export function installedCodex(o: { CODEX_BIN: string; DATA_DIR: string }): boolean {
  const bin = codexBin(o)
  return bin.includes('/') || bin.includes('\\') ? existsSync(bin) : Boolean(Bun.which(bin))
}
