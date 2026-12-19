import { useState } from 'react'
import { fotosDoChapeu } from '../cliente/chapeus'
import { useCarrega } from './carga'

export function useFotosDoChapeu(id: string): string[] | null {
  const [lista, setLista] = useState<string[] | null>(null)
  useCarrega(
    (vivo) => {
      if (id === 'nenhum') {
        setLista(null)
        return
      }
      return fotosDoChapeu(id).then((v) => {
        if (vivo()) setLista(v)
      })
    },
    [id],
  )
  return lista
}
