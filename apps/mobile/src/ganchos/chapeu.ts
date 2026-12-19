import { useState } from 'react'
import { useCarrega } from './carga'

export function useFotosDoChapeu(
  id: string,
  baixa: (id: string) => Promise<string[] | null>,
): string[] | null {
  const [lista, setLista] = useState<string[] | null>(null)
  useCarrega(
    (vivo) => {
      if (id === 'nenhum') {
        setLista(null)
        return
      }
      return baixa(id).then((v) => {
        if (vivo()) setLista(v)
      })
    },
    [id],
  )
  return lista
}
