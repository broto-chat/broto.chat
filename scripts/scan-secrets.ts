import { readFileSync } from 'node:fs'

export type Finding = { arquivo: string; linha: number; regra: string }

const RULES: { nome: string; re: RegExp }[] = [
  { nome: 'private key', re: new RegExp(`-----BEGIN ${'[A-Z ]*'}PRIVATE ${'KEY'}-----`) },
  { nome: 'AWS key', re: new RegExp(`\\b(AK${'IA'}|AS${'IA'})[0-9A-Z]{16}\\b`) },
  { nome: 'GitHub token', re: new RegExp(`\\bgh[pousr]${'_'}[A-Za-z0-9]{36,}\\b`) },
  { nome: 'Slack token', re: new RegExp(`\\bxox[baprs]${'-'}[A-Za-z0-9-]{20,}`) },
  { nome: 'AI key', re: new RegExp(`\\bsk${'-'}(ant-)?[A-Za-z0-9_-]{32,}`) },
]

export function scanText(file: string, text: string): Finding[] {
  const findings: Finding[] = []
  text.split('\n').forEach((line, i) => {
    for (const r of RULES) {
      if (r.nome === 'AI key' && file.endsWith('.test.ts')) continue
      if (r.re.test(line)) findings.push({ arquivo: file, linha: i + 1, regra: r.nome })
    }
  })
  return findings
}

if (import.meta.main) {
  const list = Bun.spawnSync(['git', 'ls-files', '-z']).stdout.toString().split('\0').filter(Boolean)
  const findings: Finding[] = []
  for (const f of list) {
    if (/\.(png|jpe?g|gif|ico|icns|woff2?|zip|lock)$/.test(f)) continue
    let t: string
    try {
      t = readFileSync(f, 'utf8')
    } catch {
      continue
    }
    findings.push(...scanText(f, t))
  }
  for (const a of findings) console.error(`${a.arquivo}:${a.linha} ${a.regra}`)
  if (findings.length) process.exit(1)
  console.log(`secret scan ok (${list.length} files)`)
}
