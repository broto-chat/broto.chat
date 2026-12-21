import { expect, test } from 'bun:test'
import { listaDoPs, listaDoTasklist, orfaos } from './orfaos'

const PASTA = '/Applications/broto.chat.app/Contents/Resources/servidor'

const ps = [
  `  100     1 ${PASTA}/broto-servidor`,
  `  101   100 ${PASTA}/broto-maquina --servidor http://localhost:47821 --raiz /x`,
  `  200     1 ${PASTA}/broto-maquina --servidor http://localhost:58559 --raiz /x`,
  `  300   900 ${PASTA}/broto-servidor`,
  '  400     1 /Applications/Outro.app/Contents/Resources/servidor/broto-servidor',
  `  500     1 ${PASTA}/broto-notch`,
  '  600     1 /usr/bin/broto-servidor-de-outra-coisa',
].join('\n')

test('o que ficou de uma abertura anterior sai; os filhos deste app e o resto, não', () => {
  const lista = listaDoPs(ps)
  expect(lista).toHaveLength(7)
  expect(orfaos(lista, { pasta: PASTA, eu: 900, anotados: new Set() })).toEqual([100, 101, 200])
})

test('outra instalação, outro programa da pasta e o próprio app ficam', () => {
  const lista = listaDoPs(ps)
  const pids = orfaos(lista, { pasta: `${PASTA}/`, eu: 900, anotados: new Set() })
  expect(pids).not.toContain(300)
  expect(pids).not.toContain(400)
  expect(pids).not.toContain(500)
  expect(pids).not.toContain(600)
})

test('no Windows, sem caminho: só o que o app anotou e ainda tem o nome nosso', () => {
  const lista = listaDoTasklist(
    [
      '"broto-servidor.exe","1200","Console","1","90.000 K"',
      '"broto-maquina.exe","1300","Console","1","30.000 K"',
      '"notepad.exe","1400","Console","1","8.000 K"',
      '"broto-servidor.exe","1500","Console","1","90.000 K"',
    ].join('\r\n'),
  )
  expect(
    orfaos(lista, { pasta: 'C:\\broto\\servidor', eu: 1, anotados: new Set([1200, 1300, 1400]) }),
  ).toEqual([1200, 1300])
})
