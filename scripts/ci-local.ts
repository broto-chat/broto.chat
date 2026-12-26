const quick = process.argv.includes('--rapido')

const steps: { nome: string; cmd: string[]; rede?: boolean }[] = [
  { nome: 'test', cmd: ['bun', 'run', 'test'] },
  { nome: 'typecheck', cmd: ['bun', 'run', 'typecheck'] },
  { nome: 'lint', cmd: ['bun', 'run', 'lint'] },
  { nome: 'migration round trip', cmd: ['bun', 'test', 'packages/db/src/migrations.test.ts'] },
  { nome: 'package boundaries', cmd: ['bun', 'scripts/boundaries.ts'] },
  { nome: 'project contract', cmd: ['bun', 'scripts/verify.ts'] },
  { nome: 'dependency licenses', cmd: ['bun', 'scripts/licenses.ts'] },
  { nome: 'secret scan', cmd: ['bun', 'scripts/scan-secrets.ts'] },
  { nome: 'dependency audit', cmd: ['bun', 'audit', '--audit-level=high'], rede: true },
]

const failures: string[] = []
for (const p of steps) {
  if (quick && p.rede) {
    console.log(`\n— ${p.nome}: skipped (--rapido)`)
    continue
  }
  console.log(`\n▶ ${p.nome}`)
  const r = Bun.spawnSync(p.cmd, { stdout: 'inherit', stderr: 'inherit' })
  if (r.exitCode !== 0) failures.push(p.nome)
}

console.log('\n──────────')
if (failures.length) {
  console.error(`Failed: ${failures.join(', ')}`)
  process.exit(1)
}
console.log('All good.')
