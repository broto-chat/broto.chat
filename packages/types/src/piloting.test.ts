import { describe, expect, test } from 'bun:test'
import { confidenceFile, targetProblems, validateContract, validateMap } from './contract'

const fn = (piloting: unknown) => ({
  versao: 1,
  funcoes: [
    { id: 'ajustes-geral', nome: 'Identidade', rota: '/ajustes/geral', oQue: 'x', pilotagem: piloting },
  ],
})

const good = {
  comoChegar: ['Ajustes na barra da esquerda', 'Identidade'],
  partida: '/',
  passos: [
    { clicar: { papel: 'button', nome: 'Configurações' } },
    { esperar: { texto: 'Identidade' } },
    { digitar: 'Time', em: { rotulo: 'Nome do workspace' } },
    { tecla: 'Enter' },
    { clicar: { acao: 'salvar' } },
    { retrato: 'identidade' },
  ],
  efeito: { oQue: 'A identidade abre.', rota: '/ajustes/geral', ver: [{ texto: 'Fuso horário' }] },
}

const errors = (piloting: unknown) => {
  const v = validateMap(fn(piloting))
  return v.ok ? [] : v.erros
}

describe('piloting in the function map', () => {
  test('without piloting still works; with good piloting too', () => {
    expect(validateMap({ versao: 1, funcoes: [{ id: 'a', nome: 'A', rota: '/', oQue: 'x' }] }).ok).toBe(true)
    expect(errors(good)).toEqual([])
  })

  test('a target has only one way to be found, and a known role', () => {
    expect(targetProblems({ papel: 'button', nome: 'Ok' }, 'a')).toEqual([])
    expect(targetProblems({ papel: 'botao' }, 'a')[0]).toContain('a.papel is one of')
    expect(targetProblems({ texto: 'x', acao: 'y' }, 'a')).toEqual([
      'a: target has exactly one of papel, rotulo, acao or texto',
    ])
    expect(targetProblems({ rotulo: 'x', nome: 'y' }, 'a')).toEqual(['a.nome only works with papel'])
    expect(targetProblems('#id', 'a')).toEqual(['a: target is an object with papel, rotulo, acao or texto'])
  })

  test('says what is wrong in each part', () => {
    expect(
      errors({
        comoChegar: [],
        partida: 'ajustes',
        passos: [
          { dormir: 500 },
          { tecla: 'F5' },
          { retrato: 'Com Espaço' },
          { digitar: 3, em: { texto: 'a' } },
        ],
        efeito: { oQue: 'abre' },
      }),
    ).toEqual([
      'funcoes[0].pilotagem.comoChegar is the list of the path, from the point of view of whoever uses it',
      'funcoes[0].pilotagem.partida starts with /',
      'funcoes[0].pilotagem.passos[0]: step is clicar, digitar, tecla, esperar or retrato',
      'funcoes[0].pilotagem.passos[1].tecla is one of Enter, Escape, Tab, ArrowDown, ArrowUp',
      'funcoes[0].pilotagem.passos[2].retrato is a lowercase name with hyphens',
      'funcoes[0].pilotagem.passos[3].digitar needs the text',
      'funcoes[0].pilotagem.efeito needs rota or ver to check',
    ])
    expect(errors({ ...good, passos: [] })).toEqual(['funcoes[0].pilotagem.passos needs at least one step'])
    expect(errors({ ...good, efeito: { rota: '/' } })).toEqual([
      'funcoes[0].pilotagem.efeito.oQue says what is seen at the end',
    ])
  })
})

describe('performance ratchet in the contract', () => {
  test('broto.json points to it, and it is a trusted file', () => {
    const v = validateContract({ versao: 1, portoes: [], regras: [], desempenho: 'broto.desempenho.json' })
    expect(v.ok).toBe(true)
    expect(validateContract({ versao: 1, desempenho: '' }).ok).toBe(false)
    expect(confidenceFile('broto.desempenho.json')).toBe(true)
    expect(confidenceFile('medidas/rapidez.json', { desempenho: 'medidas/rapidez.json' })).toBe(true)
    expect(confidenceFile('medidas/rapidez.json')).toBe(false)
  })
})
