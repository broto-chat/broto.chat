import { readFileSync, renameSync, writeFileSync } from 'node:fs'

export type SecretSource =
  'arquivo' | 'migrar' | 'servidor' | 'keychain-ler' | 'keychain-novo' | 'indisponivel'

export interface SecretState {
  temArquivo: boolean
  temKeychain: boolean
  adhoc: boolean
  cofreDisponivel: () => boolean
}

export function secretSource(e: SecretState): SecretSource {
  if (e.temArquivo) return 'arquivo'
  if (e.adhoc) return e.temKeychain ? 'migrar' : 'servidor'
  if (e.temKeychain) return 'keychain-ler'
  return e.cofreDisponivel() ? 'keychain-novo' : 'indisponivel'
}

export function migrateSecret(saved: string, file: string, decrypt: (data: Buffer) => string): void {
  const secret = decrypt(readFileSync(saved))
  writeFileSync(`${file}.novo`, secret, { mode: 0o600 })
  renameSync(`${file}.novo`, file)
  renameSync(saved, `${saved}.migrado`)
}
