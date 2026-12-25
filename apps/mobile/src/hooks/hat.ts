import { useState } from 'react'
import { useLoad } from './load'

export function useHatPhotos(
  id: string,
  download: (id: string) => Promise<string[] | null>,
): string[] | null {
  const [list, setList] = useState<string[] | null>(null)
  useLoad(
    (alive) => {
      if (id === 'nenhum') {
        setList(null)
        return
      }
      return download(id).then((v) => {
        if (alive()) setList(v)
      })
    },
    [id],
  )
  return list
}
