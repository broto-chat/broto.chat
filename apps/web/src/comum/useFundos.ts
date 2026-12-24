import { useState } from 'react'
import { useEvento } from '../ganchos/evento'
import { useQuandoMuda } from '../ganchos/quandoMuda'
import { lePrefs, type PrefsFundo } from './fundoConversa'

const chave = (ws: string) => `broto:fundo:${ws}`
const EVENTO = 'broto-fundo'

function le(ws: string): PrefsFundo {
  try {
    return lePrefs(localStorage.getItem(chave(ws)))
  } catch {
    return lePrefs(null)
  }
}

export function useFundos(ws: string): [PrefsFundo, (p: PrefsFundo) => void] {
  const [p, setP] = useState(() => le(ws))
  useQuandoMuda([ws], () => setP(le(ws)))
  useEvento('janela', 'storage', () => setP(le(ws)))
  useEvento('janela', EVENTO, () => setP(le(ws)))
  const guarda = (novo: PrefsFundo) => {
    setP(novo)
    try {
      localStorage.setItem(chave(ws), JSON.stringify(novo))
    } catch {}
    window.dispatchEvent(new Event(EVENTO))
  }
  return [p, guarda]
}
