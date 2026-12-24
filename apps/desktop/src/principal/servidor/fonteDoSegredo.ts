import { readFileSync, renameSync, writeFileSync } from 'node:fs'

export type FonteDoSegredo =
  'arquivo' | 'migrar' | 'servidor' | 'keychain-ler' | 'keychain-novo' | 'indisponivel'

export interface EstadoDoSegredo {
  temArquivo: boolean
  temKeychain: boolean
  adhoc: boolean
  cofreDisponivel: () => boolean
}

export function fonteDoSegredo(e: EstadoDoSegredo): FonteDoSegredo {
  if (e.temArquivo) return 'arquivo'
  if (e.adhoc) return e.temKeychain ? 'migrar' : 'servidor'
  if (e.temKeychain) return 'keychain-ler'
  return e.cofreDisponivel() ? 'keychain-novo' : 'indisponivel'
}

export function migraSegredo(guardado: string, arquivo: string, decifra: (dado: Buffer) => string): void {
  const segredo = decifra(readFileSync(guardado))
  writeFileSync(`${arquivo}.novo`, segredo, { mode: 0o600 })
  renameSync(`${arquivo}.novo`, arquivo)
  renameSync(guardado, `${guardado}.migrado`)
}
