import { readState } from './state'

const downloadedPhotos = new Map<string, Promise<string[] | null>>()

function download(id: string): Promise<string[] | null> {
  const base = readState().cliente?.base
  if (!base) return Promise.resolve(null)
  const request = fetch(`${base}/chapeus/${encodeURIComponent(id)}.json`)
    .then((r) => (r.ok ? r.json() : null))
    .then((v: unknown) =>
      Array.isArray(v) && v.every((x) => typeof x === 'string') ? (v as string[]) : null,
    )
    .catch(() => null)
    .then((v) => {
      if (!v) downloadedPhotos.delete(id)
      return v
    })
  downloadedPhotos.set(id, request)
  return request
}

export const hatPhotos = (id: string) => downloadedPhotos.get(id) ?? download(id)
