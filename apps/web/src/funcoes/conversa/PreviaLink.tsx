import { useState } from 'react'
import { api, type LinkPreview } from '../../cliente/api'
import { useEstado } from '../../cliente/store'
import { useCarrega } from '../../ganchos/carga'

const vistas = new Map<string, Promise<LinkPreview | null>>()

export function PreviaDeLink({ url }: { url: string }) {
  const ws = useEstado((e) => e.ws) as string
  const [previa, setPrevia] = useState<LinkPreview | null>(null)
  useCarrega(
    (vivo) => {
      const chave = `${ws} ${url}`
      let p = vistas.get(chave)
      if (!p) {
        p = api
          .previa(ws, url)
          .then((r) => r.previa)
          .catch(() => null)
        vistas.set(chave, p)
      }
      p.then((x) => vivo() && setPrevia(x))
    },
    [ws, url],
  )
  if (!previa) return null
  return (
    <a className="previa-link" href={url} target="_blank" rel="noreferrer noopener">
      <span className="previa-site">{previa.site}</span>
      <span className="previa-titulo">{previa.titulo}</span>
      {previa.descricao && <span className="previa-descricao">{previa.descricao}</span>}
    </a>
  )
}
