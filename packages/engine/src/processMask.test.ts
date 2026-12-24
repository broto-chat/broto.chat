import { describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { processMask } from './tools/processes'

const TOKEN = 'ghs_TokenDeMentiraDoTime1234567890'

describe('processMask', () => {
  test('hides the raw token, in base64 and inside the Basic header', async () => {
    const dir = temporaryFolder('broto-mascara-')
    try {
      const db = new Db(join(dir, 'broto.db'))
      const hide = await processMask(
        { db, workspaceId: 'w', credencialGit: async () => TOKEN },
        { id: 'p-mascara-1', github: true },
      )
      expect(hide).not.toBeNull()
      const basic = btoa(`x-access-token:${TOKEN}`)
      const output = hide?.(`cru ${TOKEN}\nb64 ${btoa(TOKEN)}\nAuthorization: Basic ${basic}`) ?? ''
      expect(output).not.toContain(TOKEN)
      expect(output).not.toContain(btoa(TOKEN))
      expect(output).not.toContain(basic)
      db.close()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('unable to fetch the token, returns null and the output is withheld', async () => {
    const dir = temporaryFolder('broto-mascara-')
    try {
      const db = new Db(join(dir, 'broto.db'))
      const hide = await processMask(
        { db, workspaceId: 'w', credencialGit: async () => null },
        { id: 'p-mascara-2', github: true },
      )
      expect(hide).toBeNull()
      db.close()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
