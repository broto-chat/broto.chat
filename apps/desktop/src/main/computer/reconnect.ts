export async function connectKeepingRefusal<M extends { recusada?: boolean }>(
  machine: M,
  wasRefused: boolean,
  store: (m: M) => void,
  connect: (m: M) => Promise<unknown>,
) {
  store(machine)
  try {
    await connect(machine)
  } catch (error) {
    if (wasRefused) store({ ...machine, recusada: true })
    throw error
  }
}
