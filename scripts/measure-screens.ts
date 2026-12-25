import { readFileSync } from 'node:fs'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Screens } from '../apps/maquina/src/screen'

const PAGES = [
  'https://en.wikipedia.org/wiki/Linux',
  'https://github.com/broto-chat/broto.chat',
  'https://developer.mozilla.org/en-US/docs/Web/JavaScript',
  'https://www.bbc.com/news',
]
const IDLE_SECONDS = 60
const BUSY_SECONDS = 90
const MB = 1024 * 1024

const count = Number(process.argv[2])
if (!Number.isInteger(count) || count < 1) throw new Error('usage: measure-screens.ts <agents>')

const read = (file: string) => readFileSync(`/sys/fs/cgroup/${file}`, 'utf8')
const stat = (file: string, key: string) => Number(new RegExp(`^${key} (\\d+)`, 'm').exec(read(file))?.[1])
const memory = () => (Number(read('memory.current')) - stat('memory.stat', 'inactive_file')) / MB
const cpuSeconds = () => stat('cpu.stat', 'usage_usec') / 1e6

async function sample(seconds: number) {
  const started = Date.now()
  const cpu = cpuSeconds()
  const samples: number[] = []
  while (Date.now() - started < seconds * 1000) {
    samples.push(memory())
    await Bun.sleep(1000)
  }
  return {
    memoryMb: Math.round(samples.reduce((a, b) => a + b, 0) / samples.length),
    peakMb: Math.round(Math.max(...samples)),
    cores: Number(((cpuSeconds() - cpu) / ((Date.now() - started) / 1000)).toFixed(2)),
  }
}

const root = await mkdtemp(join(tmpdir(), 'measure-'))
const baseline = Math.round(memory())
const screens = new Screens(root)
const agents = Array.from({ length: count }, (_, i) => `agent${i + 1}`)
const page = (i: number) => PAGES[i % PAGES.length] as string

for (const [i, agent] of agents.entries()) await screens.navegador(agent, page(i))
await Bun.sleep(30_000)
const idle = await sample(IDLE_SECONDS)

let working = true
const work = agents.map(async (agent, i) => {
  for (let turn = 1; working; turn++) {
    await screens.navegador(agent, page(i + turn))
    for (let step = 0; step < 4 && working; step++) {
      await screens.mouse(agent, { acao: 'rolar', x: 640, y: 400, direcao: 'baixo' })
      await screens.foto(agent)
      await Bun.sleep(1000)
    }
  }
})
const busy = await sample(BUSY_SECONDS)
working = false
await Promise.all(work)
await mkdir('shots', { recursive: true })
for (const agent of agents)
  await Bun.write(`shots/${count}-${agent}.png`, Buffer.from((await screens.foto(agent)).png, 'base64'))

const browsers = Bun.spawnSync(['pgrep', '-fc', '--', '--type=renderer']).stdout.toString().trim()
console.log(JSON.stringify({ agents: count, baseline, idle, busy, renderers: Number(browsers) }))
await rm(root, { recursive: true, force: true }).catch(() => {})
process.exit(0)
