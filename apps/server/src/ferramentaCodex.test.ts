import { expect, test } from 'bun:test'
import { CODEX_VERSION, installCodex } from './codexTool'

test('installs the pinned Codex version in the data folder, with no root needed', async () => {
  if (!Bun.which('npm')) return
  const chamadas: string[][] = []
  await installCodex('/dados', async (argv) => {
    chamadas.push(argv)
    return { codigo: 0, saida: '' }
  })
  expect(chamadas[0]?.slice(1)).toEqual([
    'install',
    '-g',
    '--prefix',
    '/dados/ferramentas/codex',
    '--no-fund',
    '--no-audit',
    `@openai/codex@${CODEX_VERSION}`,
  ])
})

test('failing npm becomes an error with the end of the output', async () => {
  if (!Bun.which('npm')) return
  await expect(
    installCodex('/dados', async () => ({ codigo: 1, saida: 'npm ERR! no space left on disk' })),
  ).rejects.toThrow('no space left on disk')
})
