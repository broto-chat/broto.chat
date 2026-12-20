const rapido = process.argv.includes('--rapido')

const passos: { nome: string; cmd: string[]; rede?: boolean }[] = [
  { nome: 'test', cmd: ['bun', 'run', 'test'] },
  { nome: 'typecheck', cmd: ['bun', 'run', 'typecheck'] },
  { nome: 'lint', cmd: ['bun', 'run', 'lint'] },
  { nome: 'migrações ida e volta', cmd: ['bun', 'test', 'packages/db/src/migracoes.test.ts'] },
  { nome: 'fronteiras entre pacotes', cmd: ['bun', 'scripts/fronteiras.ts'] },
  { nome: 'contrato do projeto', cmd: ['bun', 'scripts/verificar.ts'] },
  { nome: 'licenças', cmd: ['bun', 'scripts/licencas.ts'] },
  { nome: 'varredura de segredos', cmd: ['bun', 'scripts/varrer-segredos.ts'] },
  { nome: 'auditoria de dependências', cmd: ['bun', 'audit', '--audit-level=high'], rede: true },
]

const falhas: string[] = []
for (const p of passos) {
  if (rapido && p.rede) {
    console.log(`\n— ${p.nome}: pulado (--rapido)`)
    continue
  }
  console.log(`\n▶ ${p.nome}`)
  const r = Bun.spawnSync(p.cmd, { stdout: 'inherit', stderr: 'inherit' })
  if (r.exitCode !== 0) falhas.push(p.nome)
}

console.log('\n──────────')
if (falhas.length) {
  console.error(`Falhou: ${falhas.join(', ')}`)
  process.exit(1)
}
console.log('Tudo certo.')
