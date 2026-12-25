import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import {
  CONTRACT_FILE,
  type ContractFinding,
  compareRatchet,
  countFindings,
  DEFAULT_RATCHET,
  initialRatchet,
  lowerRatchet,
  outputFindings,
  type ProjectContract,
  proofCommand,
  proofFailures,
  type Ratchet,
  RULE_LOCALE,
  ratchetTotal,
  ruleArgv,
  ruleReport,
  validateContract,
} from '../packages/types/src/contract'

export interface GateResult {
  nome: string
  ok: boolean
  segundos: number
  saida: string
}

export function readContract(root: string): ProjectContract {
  const path = join(root, CONTRACT_FILE)
  const v = validateContract(JSON.parse(readFileSync(path, 'utf8')), { exigeExemplos: true })
  if (!v.ok) throw new Error(`invalid broto.json:\n${v.erros.map((e) => `- ${e}`).join('\n')}`)
  return v.contrato
}

export function runRules(root: string, contract: ProjectContract): ContractFinding[] {
  const findings: ContractFinding[] = []
  for (const r of contract.regras) {
    const p = Bun.spawnSync(ruleArgv(r), {
      cwd: root,
      env: { ...process.env, LC_ALL: RULE_LOCALE },
      stdout: 'pipe',
      stderr: 'pipe',
    })
    const gitGrepFoundNothing = p.exitCode === 1
    if (p.exitCode !== 0 && !gitGrepFoundNothing)
      throw new Error(`regra ${r.id}: ${p.stderr.toString().trim()}`)
    findings.push(...outputFindings(r, p.stdout.toString()))
  }
  return findings
}

export async function ruleProof(contract: ProjectContract): Promise<string[]> {
  const failures = await Promise.all(
    contract.regras.map(async (r) => {
      const p = Bun.spawn(['sh', '-c', proofCommand(r)], { stdout: 'pipe', stderr: 'pipe' })
      return proofFailures(r, await new Response(p.stdout).text())
    }),
  )
  return failures.flat()
}

export function readRatchet(root: string, contract: ProjectContract): Ratchet {
  const path = join(root, contract.catraca ?? DEFAULT_RATCHET)
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as Ratchet) : {}
}

function recordRatchet(root: string, contract: ProjectContract, c: Ratchet) {
  const path = join(root, contract.catraca ?? DEFAULT_RATCHET)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify(c, null, 2)}\n`)
}

async function runGates(root: string, contract: ProjectContract): Promise<GateResult[]> {
  const out: GateResult[] = []
  for (const p of contract.portoes) {
    const t0 = performance.now()
    const proc = Bun.spawn(['bash', '-lc', p.comando], { cwd: root, stdout: 'pipe', stderr: 'pipe' })
    const limit = setTimeout(() => proc.kill(), (p.segundos ?? 600) * 1000)
    const [only, condition, code] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ])
    clearTimeout(limit)
    const output = `${only}${condition}`.trim()
    out.push({
      nome: p.nome,
      ok: code === 0,
      segundos: Math.round((performance.now() - t0) / 1000),
      saida: output.slice(-4000),
    })
  }
  return out
}

if (import.meta.main) {
  const { values: o } = parseArgs({
    options: {
      portoes: { type: 'boolean' },
      descer: { type: 'boolean' },
      adotar: { type: 'string' },
      json: { type: 'boolean' },
      raiz: { type: 'string' },
    },
  })
  const root = resolve(o.raiz ?? join(import.meta.dir, '..'))
  let contract: ProjectContract
  try {
    contract = readContract(root)
  } catch (e) {
    console.error((e as Error).message)
    process.exit(2)
  }
  const failuresOfProofs = await ruleProof(contract)
  if (failuresOfProofs.length) {
    console.error(
      `A rule that does not prove what it says does not enter the contract:\n${failuresOfProofs.map((f) => `- ${f}`).join('\n')}\nFix the pattern or the examples in broto.json.`,
    )
    process.exit(2)
  }
  const findings = runRules(root, contract)
  const current = countFindings(contract.regras, findings)
  let saved = readRatchet(root, contract)

  if (o.adotar) {
    if (!contract.regras.some((r) => r.id === o.adotar)) {
      console.error(`There is no rule "${o.adotar}" in broto.json.`)
      process.exit(2)
    }
    saved = { ...saved, [o.adotar]: initialRatchet(current)[o.adotar] ?? {} }
    recordRatchet(root, contract, lowerRatchet(saved, current, contract.regras))
    console.log(
      `Rule ${o.adotar} adopted with ${ratchetTotal({ x: saved[o.adotar] ?? {} })} occurrence(s) in the ratchet.`,
    )
    process.exit(0)
  }

  const comp = compareRatchet(saved, current)
  if (o.descer && !comp.piorou.length) {
    saved = lowerRatchet(saved, current, contract.regras)
    recordRatchet(root, contract, saved)
  }
  const final = o.descer ? compareRatchet(saved, current) : comp
  const gates = o.portoes ? await runGates(root, contract) : []
  const failed = gates.filter((p) => !p.ok)

  if (o.json) {
    console.log(
      JSON.stringify(
        { piorou: final.piorou, melhorou: final.melhorou, achados: findings.length, portoes: gates },
        null,
        2,
      ),
    )
  } else {
    const rel = ruleReport(contract.regras, final, findings)
    if (rel) console.error(`${rel}\n`)
    if (final.melhorou.length)
      console.error(
        `The ratchet is above the code in ${final.melhorou.length} file(s). Run "bun run verificar --descer" and include broto.catraca.json.`,
      )
    for (const p of gates) console.log(`${p.ok ? 'passed' : 'failed'}  ${p.nome} (${p.segundos} s)`)
    for (const p of failed) console.error(`\n${p.nome}:\n${p.saida}`)
    if (!rel && !final.melhorou.length && !failed.length)
      console.log(
        `Contract up to date: ${contract.regras.length} rules, ${ratchetTotal(saved)} old occurrence(s) in the ratchet.`,
      )
  }
  process.exit(final.piorou.length || final.melhorou.length || failed.length ? 1 : 0)
}
