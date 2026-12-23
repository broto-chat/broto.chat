import { describe, expect, test } from 'bun:test'
import { acessosDoPapel, programaOuTesta } from './papeis'

describe('access by role', () => {
  test('dev and QA code or test; PM and right-hand do not', () => {
    expect(programaOuTesta('Dev full stack: implementa as tarefas numa branch própria')).toBe(true)
    expect(programaOuTesta('QA: testa, aprova ou reprova')).toBe(true)
    expect(programaOuTesta('Desenvolvedora back-end')).toBe(true)
    expect(programaOuTesta('Engenheiro de testes')).toBe(true)
    expect(programaOuTesta('PM: refina as tarefas, distribui entre os devs e acompanha')).toBe(false)
    expect(programaOuTesta('Braço direito')).toBe(false)
    expect(programaOuTesta('Gerente de produto')).toBe(false)
    expect(programaOuTesta('')).toBe(false)
  })

  test('whoever codes gets commands and files, and what came written wins', () => {
    expect(acessosDoPapel('Dev')).toEqual({ comandos: 'escrever', arquivos: 'escrever' })
    expect(acessosDoPapel('QA', { comandos: 'ler' })).toEqual({ comandos: 'ler', arquivos: 'escrever' })
    expect(acessosDoPapel('Atendimento', { web: 'ler' })).toEqual({ web: 'ler' })
  })
})
