import { describe, expect, test } from 'bun:test'
import { erroAntigoLegivel } from './caixa'
import { CODIGOS_ERRO_CONTA, ehCodigoErroConta, listaDeNomes, textoErroConta } from './erroConta'
import { usaIdiomaNosTestes } from './idiomaNosTestes'

usaIdiomaNosTestes('pt-BR')

const FUSO = 'America/Sao_Paulo'
const AGORA = Date.UTC(2026, 11, 17, 12, 0)

describe('account error text: a short sentence and the right button for each code', () => {
  test('sem_conta: connect', () => {
    expect(textoErroConta({ codigo: 'sem_conta', conta: 'Anthropic' })).toEqual({
      titulo: 'Nenhuma conta de IA conectada.',
      apoio: 'Conecte uma para os agentes responderem.',
      acao: 'conectar',
      rotulo: 'Conectar conta',
    })
  })
  test('conta_desconectada: reconnect, naming the agent', () => {
    expect(textoErroConta({ codigo: 'conta_desconectada', conta: 'Claude Code' }, { agente: 'Lia' })).toEqual(
      {
        titulo: 'A conta Claude Code saiu.',
        apoio: 'Reconecte para Lia voltar a responder.',
        acao: 'reconectar',
        rotulo: 'Reconectar conta',
      },
    )
  })
  test('login_expirado: reconnect; without an agent it speaks about all of them', () => {
    expect(textoErroConta({ codigo: 'login_expirado', conta: 'Claude Code' })).toEqual({
      titulo: 'O login da conta Claude Code venceu.',
      apoio: 'Entre de novo para os agentes voltarem a responder.',
      acao: 'reconectar',
      rotulo: 'Reconectar conta',
    })
  })
  test('credito_esgotado: see the accounts', () => {
    expect(textoErroConta({ codigo: 'credito_esgotado', conta: 'OpenAI' })).toEqual({
      titulo: 'O crédito da conta OpenAI acabou.',
      apoio: 'Ponha crédito no provedor ou troque de conta.',
      acao: 'ver_contas',
      rotulo: 'Ver contas de IA',
    })
  })
  test('limite_esgotado: says when it is back, in the workspace time zone', () => {
    const volta = (voltaEm?: number) =>
      textoErroConta(
        { codigo: 'limite_esgotado', conta: 'Claude Code', ...(voltaEm ? { voltaEm } : {}) },
        { fuso: FUSO, agora: AGORA },
      )
    expect(volta().titulo).toBe('A conta Claude Code chegou ao limite.')
    expect(volta().rotulo).toBe('Ver contas de IA')
    expect(volta(Date.UTC(2026, 11, 17, 17, 30)).apoio).toBe('Volta por volta das 14:30.')
    expect(volta(Date.UTC(2026, 11, 18, 12, 0)).apoio).toBe('Volta amanhã por volta das 09:00.')
    expect(volta(Date.UTC(2026, 11, 20, 12, 0)).apoio).toBe('Volta em 20/12 por volta das 09:00.')
    expect(volta().apoio).toBe('Volta sozinha mais tarde.')
    expect(volta(AGORA - 1).apoio).toBe('Volta sozinha mais tarde.')
  })
  test('falha_do_provedor: try again', () => {
    expect(textoErroConta({ codigo: 'falha_do_provedor', conta: 'Anthropic' })).toEqual({
      titulo: 'A Anthropic não respondeu.',
      apoio: 'Costuma voltar em poucos minutos.',
      acao: 'tentar_de_novo',
      rotulo: 'Tentar de novo',
    })
  })
  test('without the account name the sentence still reads well', () => {
    expect(textoErroConta({ codigo: 'login_expirado' }).titulo).toBe('O login da conta de IA venceu.')
    expect(textoErroConta({ codigo: 'falha_do_provedor' }).titulo).toBe('A conta de IA não respondeu.')
  })
  test('who does not manage the accounts gets no account button and learns who to ask', () => {
    for (const codigo of CODIGOS_ERRO_CONTA) {
      const t = textoErroConta({ codigo, conta: 'X' }, { podeContas: false })
      if (codigo === 'falha_do_provedor') expect(t.acao).toBe('tentar_de_novo')
      else
        expect(t).toMatchObject({
          acao: null,
          rotulo: null,
          apoio: 'Peça a quem cuida das contas de IA do time.',
        })
    }
  })
})

test('only the codes that have a screen text are account errors', () => {
  expect(ehCodigoErroConta('login_expirado')).toBe(true)
  expect(ehCodigoErroConta('contexto_estourado')).toBe(false)
  expect(ehCodigoErroConta(undefined)).toBe(false)
})

test('name list: up to three names, then how many more', () => {
  expect(listaDeNomes(['Lia', 'Lia'])).toBe('Lia')
  expect(listaDeNomes(['Lia', 'Davi'])).toBe('Lia e Davi')
  expect(listaDeNomes(['Lia', 'Davi', 'Caio'])).toBe('Lia, Davi e Caio')
  expect(listaDeNomes(['Lia', 'Davi', 'Caio', 'Téo', 'Dani'])).toBe('Lia, Davi, Caio e mais 2')
})

describe('old error without a code', () => {
  test('drops the JSON and keeps the first readable line', () => {
    expect(erroAntigoLegivel('{"a":1}\nDeu ruim no passo 3\n{"session_id":"abc"}')).toBe(
      'Deu ruim no passo 3',
    )
  })
  test('raw CLI output becomes the short sentence', () => {
    const t = erroAntigoLegivel(
      'Claude Code saiu com 1: {"is_error":true,"result":"Credit balance is too low"}',
    )
    expect(t).toContain('crédito')
    expect(t).not.toMatch(/[{}]|is_error/)
  })
  test('cuts at 120 characters', () => {
    const t = erroAntigoLegivel('a'.repeat(300))
    expect(t).toHaveLength(120)
    expect(t.endsWith('…')).toBe(true)
  })
  test('nothing readable: points to the error report', () => {
    expect(erroAntigoLegivel('\n  {"x":1}\n[1,2]')).toBe('O motivo ficou no relatório de erros.')
  })
  test('hides file paths and secrets, keeps web addresses', () => {
    expect(erroAntigoLegivel("ENOENT: open '/Users/ana/app/config.json'")).toBe("ENOENT: open '…'")
    expect(erroAntigoLegivel('Falhou em https://api.exemplo.com/v1/chat')).toContain(
      'api.exemplo.com/v1/chat',
    )
    expect(erroAntigoLegivel('Bearer sk-ant-abcdefghijklmnop1234')).not.toContain(
      'sk-ant-abcdefghijklmnop1234',
    )
  })
})
