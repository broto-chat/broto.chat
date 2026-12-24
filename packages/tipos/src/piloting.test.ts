import { describe, expect, test } from 'bun:test'
import { arquivoDeConfianca, problemasNoAlvo, validaContrato, validaMapa } from './contrato'

const funcao = (pilotagem: unknown) => ({
  versao: 1,
  funcoes: [{ id: 'ajustes-geral', nome: 'Identidade', rota: '/ajustes/geral', oQue: 'x', pilotagem }],
})

const boa = {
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

const erros = (pilotagem: unknown) => {
  const v = validaMapa(funcao(pilotagem))
  return v.ok ? [] : v.erros
}

describe('piloting in the function map', () => {
  test('without piloting still works; with good piloting too', () => {
    expect(validaMapa({ versao: 1, funcoes: [{ id: 'a', nome: 'A', rota: '/', oQue: 'x' }] }).ok).toBe(true)
    expect(erros(boa)).toEqual([])
  })

  test('a target has only one way to be found, and a known role', () => {
    expect(problemasNoAlvo({ papel: 'button', nome: 'Ok' }, 'a')).toEqual([])
    expect(problemasNoAlvo({ papel: 'botao' }, 'a')[0]).toContain('a.papel is one of')
    expect(problemasNoAlvo({ texto: 'x', acao: 'y' }, 'a')).toEqual([
      'a: target has exactly one of papel, rotulo, acao or texto',
    ])
    expect(problemasNoAlvo({ rotulo: 'x', nome: 'y' }, 'a')).toEqual(['a.nome only works with papel'])
    expect(problemasNoAlvo('#id', 'a')).toEqual(['a: target is an object with papel, rotulo, acao or texto'])
  })

  test('says what is wrong in each part', () => {
    expect(
      erros({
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
    expect(erros({ ...boa, passos: [] })).toEqual(['funcoes[0].pilotagem.passos needs at least one step'])
    expect(erros({ ...boa, efeito: { rota: '/' } })).toEqual([
      'funcoes[0].pilotagem.efeito.oQue says what is seen at the end',
    ])
  })
})

describe('performance ratchet in the contract', () => {
  test('broto.json points to it, and it is a trusted file', () => {
    const v = validaContrato({ versao: 1, portoes: [], regras: [], desempenho: 'broto.desempenho.json' })
    expect(v.ok).toBe(true)
    expect(validaContrato({ versao: 1, desempenho: '' }).ok).toBe(false)
    expect(arquivoDeConfianca('broto.desempenho.json')).toBe(true)
    expect(arquivoDeConfianca('medidas/rapidez.json', { desempenho: 'medidas/rapidez.json' })).toBe(true)
    expect(arquivoDeConfianca('medidas/rapidez.json')).toBe(false)
  })
})
