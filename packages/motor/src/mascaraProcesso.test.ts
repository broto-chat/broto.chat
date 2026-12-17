/** A saída de um processo que recebeu o token do GitHub do time chega ao agente sem ele, em nenhuma forma. */
import { describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Banco } from '@broto/db'
import { mascaraDoProcesso } from './ferramentas/processos'

const TOKEN = 'ghs_TokenDeMentiraDoTime1234567890'

describe('mascaraDoProcesso', () => {
  test('esconde o token cru, em base64 e dentro do cabeçalho Basic', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'broto-mascara-'))
    try {
      const db = new Banco(join(dir, 'broto.db'))
      const esconde = await mascaraDoProcesso(
        { db, workspaceId: 'w', credencialGit: async () => TOKEN },
        { id: 'p-mascara-1', github: true },
      )
      expect(esconde).not.toBeNull()
      const basic = btoa(`x-access-token:${TOKEN}`)
      const saida = esconde?.(`cru ${TOKEN}\nb64 ${btoa(TOKEN)}\nAuthorization: Basic ${basic}`) ?? ''
      expect(saida).not.toContain(TOKEN)
      expect(saida).not.toContain(btoa(TOKEN))
      expect(saida).not.toContain(basic)
      db.fecha()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('sem conseguir buscar o token, devolve null e a saída fica retida', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'broto-mascara-'))
    try {
      const db = new Banco(join(dir, 'broto.db'))
      const esconde = await mascaraDoProcesso(
        { db, workspaceId: 'w', credencialGit: async () => null },
        { id: 'p-mascara-2', github: true },
      )
      expect(esconde).toBeNull()
      db.fecha()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
