import { afterEach, describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { usePreference } from './preference'

const original = globalThis.localStorage
afterEach(() => {
  Object.defineProperty(globalThis, 'localStorage', { value: original, configurable: true })
})
const save = (data: Record<string, string>) =>
  Object.defineProperty(globalThis, 'localStorage', {
    value: { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => (data[k] = v) },
    configurable: true,
  })

function Show({ chave }: { chave: string }) {
  const [v] = usePreference(chave, 'atividade')
  return <p>{v}</p>
}

describe('usePreferencia', () => {
  test('reads what was stored in this browser', () => {
    save({ 'broto:agrupa': '"setor"' })
    expect(renderToString(<Show chave="agrupa" />)).toContain('setor')
  })
  test('with nothing stored or a broken stored value, the initial value stays', () => {
    save({ 'broto:quebrado': '{' })
    expect(renderToString(<Show chave="nada" />)).toContain('atividade')
    expect(renderToString(<Show chave="quebrado" />)).toContain('atividade')
  })
})
