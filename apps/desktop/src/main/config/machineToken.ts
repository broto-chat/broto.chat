export interface SystemVault {
  available: () => boolean
  encrypt: (text: string) => string
  decrypt: (stored: string) => string
}

const NO_VAULT = 'claro:'

export const storeToken = (token: string, adhoc: boolean, vault: SystemVault) =>
  adhoc || !vault.available() ? `${NO_VAULT}${token}` : vault.encrypt(token)

export const openToken = (stored: string, vault: SystemVault) =>
  stored.startsWith(NO_VAULT) ? stored.slice(NO_VAULT.length) : vault.decrypt(stored)

export function tokensOutOfVault<T extends { token: string }>(machines: T[], vault: SystemVault): T[] {
  const moved = [...machines]
  for (const [i, m] of machines.entries()) {
    if (m.token.startsWith(NO_VAULT)) continue
    try {
      moved[i] = { ...m, token: `${NO_VAULT}${vault.decrypt(m.token)}` }
    } catch (e) {
      console.error('could not move a computer token out of the Keychain', e)
      break
    }
  }
  return moved
}
