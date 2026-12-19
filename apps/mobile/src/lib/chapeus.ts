import { leEstado } from './estado'

const fotosBaixadas = new Map<string, Promise<string[] | null>>()

function baixa(id: string): Promise<string[] | null> {
  const base = leEstado().cliente?.base
  if (!base) return Promise.resolve(null)
  const pedido = fetch(`${base}/chapeus/${encodeURIComponent(id)}.json`)
    .then((r) => (r.ok ? r.json() : null))
    .then((v: unknown) =>
      Array.isArray(v) && v.every((x) => typeof x === 'string') ? (v as string[]) : null,
    )
    .catch(() => null)
    .then((v) => {
      if (!v) fotosBaixadas.delete(id)
      return v
    })
  fotosBaixadas.set(id, pedido)
  return pedido
}

export const fotosDoChapeu = (id: string) => fotosBaixadas.get(id) ?? baixa(id)
