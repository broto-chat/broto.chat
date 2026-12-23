import { afterEach, describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { usePreferencia } from './preferencia'

const original = globalThis.localStorage
afterEach(() => {
  Object.defineProperty(globalThis, 'localStorage', { value: original, configurable: true })
})
const guarda = (dados: Record<string, string>) =>
  Object.defineProperty(globalThis, 'localStorage', {
    value: { getItem: (k: string) => dados[k] ?? null, setItem: (k: string, v: string) => (dados[k] = v) },
    configurable: true,
  })

function Mostra({ chave }: { chave: string }) {
  const [v] = usePreferencia(chave, 'atividade')
  return <p>{v}</p>
}

describe('usePreferencia', () => {
  test('reads what was stored in this browser', () => {
    guarda({ 'broto:agrupa': '"setor"' })
    expect(renderToString(<Mostra chave="agrupa" />)).toContain('setor')
  })
  test('with nothing stored or a broken stored value, the initial value stays', () => {
    guarda({ 'broto:quebrado': '{' })
    expect(renderToString(<Mostra chave="nada" />)).toContain('atividade')
    expect(renderToString(<Mostra chave="quebrado" />)).toContain('atividade')
  })
})
