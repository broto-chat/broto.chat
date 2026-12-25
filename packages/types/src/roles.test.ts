import { describe, expect, test } from 'bun:test'
import { programOrTest, roleAccesses } from './roles'

describe('access by role', () => {
  test('dev and QA code or test; PM and right-hand do not', () => {
    expect(programOrTest('Dev full stack: implementa as tarefas numa branch própria')).toBe(true)
    expect(programOrTest('QA: testa, aprova ou reprova')).toBe(true)
    expect(programOrTest('Desenvolvedora back-end')).toBe(true)
    expect(programOrTest('Engenheiro de testes')).toBe(true)
    expect(programOrTest('PM: refina as tarefas, distribui entre os devs e acompanha')).toBe(false)
    expect(programOrTest('Braço direito')).toBe(false)
    expect(programOrTest('Gerente de produto')).toBe(false)
    expect(programOrTest('')).toBe(false)
  })

  test('whoever codes gets commands and files, and what came written wins', () => {
    expect(roleAccesses('Dev')).toEqual({ comandos: 'write', arquivos: 'write' })
    expect(roleAccesses('QA', { comandos: 'read' })).toEqual({ comandos: 'read', arquivos: 'write' })
    expect(roleAccesses('Atendimento', { web: 'read' })).toEqual({ web: 'read' })
  })
})
