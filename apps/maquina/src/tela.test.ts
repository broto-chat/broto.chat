import { describe, expect, test } from 'bun:test'
import { argsDoXtigervnc, filtroSomenteVer } from './tela'

const depois = (args: string[], opcao: string) => args[args.indexOf(opcao) + 1]

describe('VNC do agente', () => {
  test('escuta só no socket de arquivo, legível só pelo dono, sem porta TCP', () => {
    const a = argsDoXtigervnc(40, '/raiz/telas/lia.sock')
    expect(a[0]).toBe('Xtigervnc')
    expect(depois(a, '-rfbport')).toBe('-1')
    expect(depois(a, '-nolisten')).toBe('tcp')
    expect(depois(a, '-rfbunixpath')).toBe('/raiz/telas/lia.sock')
    expect(depois(a, '-rfbunixmode')).toBe('0600')
  })
})

describe('filtro de quem só assiste', () => {
  const inicio = Buffer.concat([Buffer.from('RFB 003.008\n'), Buffer.from([1]), Buffer.from([1])])
  const pedeTela = Buffer.from([3, 0, 0, 0, 0, 0, 5, 0, 3, 32])

  test('área de transferência e tamanho da tela não passam', () => {
    const f = filtroSomenteVer()
    const texto = Buffer.from('senha')
    const areaDeTransferencia = Buffer.concat([Buffer.from([6, 0, 0, 0, 0, 0, 0, texto.length]), texto])
    const tamanho = Buffer.concat([Buffer.from([251, 0, 5, 0, 3, 32, 1, 0]), Buffer.alloc(16)])
    const saida = f(Buffer.concat([inicio, areaDeTransferencia, tamanho, pedeTela]))
    expect(saida).toEqual(Buffer.concat([inicio, pedeTela]))
  })

  test('mensagem desconhecida corta tudo o que vem depois dela', () => {
    const f = filtroSomenteVer()
    const tecla = Buffer.from([4, 1, 0, 0, 0, 0, 0, 0x61])
    const saida = f(Buffer.concat([inicio, pedeTela, Buffer.from([99, 0, 0, 0]), tecla, pedeTela]))
    expect(saida).toEqual(Buffer.concat([inicio, pedeTela]))
  })
})
