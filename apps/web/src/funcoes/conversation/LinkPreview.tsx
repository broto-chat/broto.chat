import { useState } from 'react'
import { api, type LinkPreview } from '../../cliente/api'
import { useEstado } from '../../cliente/store'
import { useLoad } from '../../ganchos/load'

const seenList = new Map<string, Promise<LinkPreview | null>>()

export function PreviewOfLink({ url }: { url: string }) {
  const ws = useEstado((e) => e.ws) as string
  const [preview, setPreview] = useState<LinkPreview | null>(null)
  useLoad(
    (alive) => {
      const key = `${ws} ${url}`
      let p = seenList.get(key)
      if (!p) {
        p = api
          .previa(ws, url)
          .then((r) => r.previa)
          .catch(() => null)
        seenList.set(key, p)
      }
      p.then((x) => alive() && setPreview(x))
    },
    [ws, url],
  )
  if (!preview) return null
  return (
    <a className="previa-link" href={url} target="_blank" rel="noreferrer noopener">
      <span className="previa-site">{preview.site}</span>
      <span className="previa-titulo">{preview.titulo}</span>
      {preview.descricao && <span className="previa-descricao">{preview.descricao}</span>}
    </a>
  )
}
