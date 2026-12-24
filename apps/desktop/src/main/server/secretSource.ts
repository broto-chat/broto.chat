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
  if (!e.cofreDisponivel()) return 'indisponivel'
  return e.temKeychain ? 'keychain-ler' : 'keychain-novo'
}
