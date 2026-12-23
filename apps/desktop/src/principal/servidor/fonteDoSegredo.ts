export type FonteDoSegredo =
  | 'arquivo'
  | 'migrar'
  | 'servidor'
  | 'keychain-ler'
  | 'keychain-novo'
  | 'indisponivel'

export interface EstadoDoSegredo {
  temArquivo: boolean
  temKeychain: boolean
  adhoc: boolean
  cofreDisponivel: () => boolean
}

export function fonteDoSegredo(e: EstadoDoSegredo): FonteDoSegredo {
  if (e.temArquivo) return 'arquivo'
  if (e.adhoc) return e.temKeychain ? 'migrar' : 'servidor'
  if (!e.cofreDisponivel()) return 'indisponivel'
  return e.temKeychain ? 'keychain-ler' : 'keychain-novo'
}
