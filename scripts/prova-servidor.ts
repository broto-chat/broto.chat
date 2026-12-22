import { enderecoDaRota } from '../packages/tipos/src/contrato'

export async function esperaOServidor(o: {
  endereco: string
  servidor?: { exited: Promise<number> }
  limiteMs?: number
  intervaloMs?: number
}): Promise<void> {
  if (!/^https?:/i.test(o.endereco)) return
  const url = enderecoDaRota(o.endereco, '/')
  const limiteMs = o.limiteMs ?? 60_000
  const ate = Date.now() + limiteMs
  const estado: { saiu: number | null } = { saiu: null }
  o.servidor?.exited.then((codigo) => {
    estado.saiu = codigo
  })
  while (Date.now() < ate) {
    const respondeu = await fetch(url, { signal: AbortSignal.timeout(2000) }).then(
      () => true,
      () => false,
    )
    if (respondeu) return
    if (estado.saiu !== null)
      throw new Error(`the proofs server exited with ${estado.saiu} before answering at ${url}`)
    await Bun.sleep(o.intervaloMs ?? 200)
  }
  throw new Error(`the proofs server did not answer at ${url} within ${Math.round(limiteMs / 1000)} s`)
}
