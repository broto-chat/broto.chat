export interface CofreDoSistema {
  disponivel: () => boolean
  cifra: (texto: string) => string
  decifra: (guardado: string) => string
}

const SEM_COFRE = 'claro:'

export const guardaToken = (token: string, adhoc: boolean, cofre: CofreDoSistema) =>
  adhoc || !cofre.disponivel() ? `${SEM_COFRE}${token}` : cofre.cifra(token)

export const abreToken = (guardado: string, cofre: CofreDoSistema) =>
  guardado.startsWith(SEM_COFRE) ? guardado.slice(SEM_COFRE.length) : cofre.decifra(guardado)

export function tokensForaDoCofre<T extends { token: string }>(maquinas: T[], cofre: CofreDoSistema): T[] {
  const novas = [...maquinas]
  for (const [i, m] of maquinas.entries()) {
    if (m.token.startsWith(SEM_COFRE)) continue
    try {
      novas[i] = { ...m, token: `${SEM_COFRE}${cofre.decifra(m.token)}` }
    } catch (e) {
      console.error('could not move a computer token out of the Keychain', e)
      break
    }
  }
  return novas
}
