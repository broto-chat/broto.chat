import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const folderIdInside = (id: string) => {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new Error('invalid id')
  return id
}

export const meetingFolder = (dataDir: string, meetingId: string) =>
  join(dataDir, 'reunioes', folderIdInside(meetingId))

export function saveAudio(dataDir: string, meetingId: string, id: string, bytes: Uint8Array) {
  const folder = meetingFolder(dataDir, meetingId)
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  writeFileSync(join(folder, `${folderIdInside(id)}.audio`), bytes, { mode: 0o600 })
}

export function readAudio(dataDir: string, meetingId: string, id: string): Uint8Array | null {
  const file = join(meetingFolder(dataDir, meetingId), `${folderIdInside(id)}.audio`)
  return existsSync(file) ? new Uint8Array(readFileSync(file)) : null
}

export function deleteAudios(dataDir: string, meetingId: string) {
  rmSync(meetingFolder(dataDir, meetingId), { recursive: true, force: true })
}
