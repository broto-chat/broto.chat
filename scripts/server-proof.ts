import { routeAddress } from '../packages/types/src/contract'

export async function waitForServer(o: {
  endereco: string
  servidor?: { exited: Promise<number> }
  limiteMs?: number
  intervaloMs?: number
}): Promise<void> {
  if (!/^https?:/i.test(o.endereco)) return
  const url = routeAddress(o.endereco, '/')
  const limitMs = o.limiteMs ?? 60_000
  const until = Date.now() + limitMs
  const state: { saiu: number | null } = { saiu: null }
  o.servidor?.exited.then((code) => {
    state.saiu = code
  })
  while (Date.now() < until) {
    const respondeu = await fetch(url, { signal: AbortSignal.timeout(2000) }).then(
      () => true,
      () => false,
    )
    if (respondeu) return
    if (state.saiu !== null)
      throw new Error(`the proofs server exited with ${state.saiu} before answering at ${url}`)
    await Bun.sleep(o.intervaloMs ?? 200)
  }
  throw new Error(`the proofs server did not answer at ${url} within ${Math.round(limitMs / 1000)} s`)
}
