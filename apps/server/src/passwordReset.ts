import { chmodSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Db } from '@broto/db'
import { hashPassword } from './auth'

export class PasswordResetError extends Error {}

export async function resetPassword(db: Db, dataDir: string, email: string): Promise<string> {
  const person = db.personByEmail(email)
  if (!person) throw new PasswordResetError('No account with that email.')
  const password = Buffer.from(crypto.getRandomValues(new Uint8Array(18))).toString('base64url')
  const file = join(dataDir, `password-${person.id}.txt`)
  rmSync(file, { force: true })
  writeFileSync(file, `${password}\n`, { mode: 0o600, flag: 'wx' })
  chmodSync(file, 0o600)
  db.updatePerson(person.id, { senhaHash: await hashPassword(password) })
  db.closeOtherSessions(person.id, null)
  for (const ws of db.workspacesOf(person.id))
    db.register({
      workspaceId: ws.id,
      tipo: 'pessoa.senha',
      atorTipo: 'system',
      atorId: null,
      resumo: `The server owner reset the password of ${person.nome}`,
      dados: { pessoaId: person.id },
    })
  return file
}
