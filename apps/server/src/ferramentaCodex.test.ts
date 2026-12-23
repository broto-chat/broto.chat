import { expect, test } from 'bun:test'
import { instalaCodex, VERSAO_DO_CODEX } from './ferramentaCodex'

test('installs the pinned Codex version in the data folder, with no root needed', async () => {
  if (!Bun.which('npm')) return
  const chamadas: string[][] = []
  await instalaCodex('/dados', async (argv) => {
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
    `@openai/codex@${VERSAO_DO_CODEX}`,
  ])
})

test('failing npm becomes an error with the end of the output', async () => {
  if (!Bun.which('npm')) return
  await expect(
    instalaCodex('/dados', async () => ({ codigo: 1, saida: 'npm ERR! no space left on disk' })),
  ).rejects.toThrow('no space left on disk')
})
