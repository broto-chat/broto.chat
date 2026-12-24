import { describe, expect, test } from 'bun:test'
import { approveOnlyInApp } from './notch'

describe('approveOnlyInApp (#655)', () => {
  test('high risk, irreversible action, vault and command only in the app', () => {
    expect(approveOnlyInApp({ risco: 'high', ferramenta: 'web_buscar' })).toBe(true)
    expect(approveOnlyInApp({ risco: 'low', irreversivel: true, ferramenta: 'email_enviar' })).toBe(true)
    expect(approveOnlyInApp({ risco: 'low', ferramenta: 'cofre_usar' })).toBe(true)
    expect(approveOnlyInApp({ risco: 'low', ferramenta: 'rodar_comando' })).toBe(true)
  })
  test('the risk is a closed type, so typecheck catches the next rename', () => {
    type Received = Parameters<typeof approveOnlyInApp>[0]['risco']
    const acceptsAnyText: string extends Received ? true : false = false
    expect(acceptsAnyText).toBe(false)
  })
  test('low and medium that are reversible can go through the notch', () => {
    expect(approveOnlyInApp({ risco: 'low', ferramenta: 'web_buscar' })).toBe(false)
    expect(approveOnlyInApp({ risco: 'medium', ferramenta: 'arquivo_escrever' })).toBe(false)
    expect(approveOnlyInApp({ risco: 'low', ferramenta: 'rodar_comandos' })).toBe(false)
  })
})
