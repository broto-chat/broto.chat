import { expect, test } from 'bun:test'
import { orphans, psList, tasklistList } from './orphans'

const FOLDER = '/Applications/broto.chat.app/Contents/Resources/servidor'

const ps = [
  `  100     1 ${FOLDER}/broto-servidor`,
  `  101   100 ${FOLDER}/broto-maquina --servidor http://localhost:47821 --raiz /x`,
  `  200     1 ${FOLDER}/broto-maquina --servidor http://localhost:58559 --raiz /x`,
  `  300   900 ${FOLDER}/broto-servidor`,
  '  400     1 /Applications/Other.app/Contents/Resources/servidor/broto-servidor',
  `  500     1 ${FOLDER}/broto-notch`,
  '  600     1 /usr/bin/broto-servidor-of-something-else',
].join('\n')

test('what was left from a previous launch goes; the children of this app and the rest do not', () => {
  const list = psList(ps)
  expect(list).toHaveLength(7)
  expect(orphans(list, { pasta: FOLDER, eu: 900, anotados: new Set() })).toEqual([100, 101, 200])
})

test('another installation, another program in the folder and the app itself stay', () => {
  const list = psList(ps)
  const pids = orphans(list, { pasta: `${FOLDER}/`, eu: 900, anotados: new Set() })
  expect(pids).not.toContain(300)
  expect(pids).not.toContain(400)
  expect(pids).not.toContain(500)
  expect(pids).not.toContain(600)
})

test('on Windows, with no path: only what the app recorded and still has our name', () => {
  const list = tasklistList(
    [
      '"broto-servidor.exe","1200","Console","1","90.000 K"',
      '"broto-maquina.exe","1300","Console","1","30.000 K"',
      '"notepad.exe","1400","Console","1","8.000 K"',
      '"broto-servidor.exe","1500","Console","1","90.000 K"',
    ].join('\r\n'),
  )
  expect(
    orphans(list, { pasta: 'C:\\broto\\servidor', eu: 1, anotados: new Set([1200, 1300, 1400]) }),
  ).toEqual([1200, 1300])
})
