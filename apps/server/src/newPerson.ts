import { VERSION } from '@broto/config'
import type { Db } from '@broto/db'
import type { Person } from '@broto/types'

export function createNewPerson(db: Db, email: string, name: string, passwordHash: string): Person {
  const person = db.createPerson(email, name, passwordHash)
  db.seenNoteMark(person.id, VERSION)
  return person
}
