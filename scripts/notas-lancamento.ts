#!/usr/bin/env bun
import { versionNotes } from '../apps/server/src/versionNotes'

export const textoDasNotas = (versao: string): string => {
  const linhas = versionNotes(versao.replace(/^v/, ''))
  return linhas.length ? `## What's new\n\n${linhas.map((l) => `- ${l}`).join('\n')}\n` : ''
}

if (import.meta.main) {
  const versao = process.argv[2]
  if (!versao) {
    console.error('usage: bun scripts/notas-lancamento.ts <version>')
    process.exit(2)
  }
  const texto = textoDasNotas(versao)
  if (!texto) {
    console.error(
      `Version ${versao} has no notes in apps/server/src/versionNotes.ts. Write them before the tag.`,
    )
    process.exit(1)
  }
  process.stdout.write(texto)
}
