import { createReadStream, writeSync } from 'node:fs'

let rest = ''
createReadStream('', { fd: 3, autoClose: false }).on('data', (d) => {
  rest += d.toString()
  const parts = rest.split('\0')
  rest = parts.pop() ?? ''
  for (const p of parts) {
    const m = JSON.parse(p)
    let result: object = {}
    if (m.method === 'Target.getTargets') result = { targetInfos: [{ targetId: 'T1', type: 'page' }] }
    if (m.method === 'Target.attachToTarget') result = { sessionId: 'S1' }
    if (m.method === 'Runtime.evaluate')
      result = { result: { value: m.sessionId === 'S1' ? `ok:${m.params.expression}` : 'sem sessão' } }
    writeSync(4, `${JSON.stringify({ id: m.id, result })}\0`)
  }
})
setTimeout(() => process.exit(0), 20_000)
