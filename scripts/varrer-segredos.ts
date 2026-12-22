import { readFileSync } from 'node:fs'

export type Achado = { arquivo: string; linha: number; regra: string }

const REGRAS: { nome: string; re: RegExp }[] = [
  { nome: 'private key', re: new RegExp(`-----BEGIN ${'[A-Z ]*'}PRIVATE ${'KEY'}-----`) },
  { nome: 'AWS key', re: new RegExp(`\\b(AK${'IA'}|AS${'IA'})[0-9A-Z]{16}\\b`) },
  { nome: 'GitHub token', re: new RegExp(`\\bgh[pousr]${'_'}[A-Za-z0-9]{36,}\\b`) },
  { nome: 'Slack token', re: new RegExp(`\\bxox[baprs]${'-'}[A-Za-z0-9-]{20,}`) },
  { nome: 'AI key', re: new RegExp(`\\bsk${'-'}(ant-)?[A-Za-z0-9_-]{32,}`) },
]

export function varrerTexto(arquivo: string, texto: string): Achado[] {
  const achados: Achado[] = []
  texto.split('\n').forEach((linha, i) => {
    for (const r of REGRAS) {
      if (r.nome === 'AI key' && arquivo.endsWith('.test.ts')) continue
      if (r.re.test(linha)) achados.push({ arquivo, linha: i + 1, regra: r.nome })
    }
  })
  return achados
}

if (import.meta.main) {
  const lista = Bun.spawnSync(['git', 'ls-files', '-z']).stdout.toString().split('\0').filter(Boolean)
  const achados: Achado[] = []
  for (const f of lista) {
    if (/\.(png|jpe?g|gif|ico|icns|woff2?|zip|lock)$/.test(f)) continue
    let t: string
    try {
      t = readFileSync(f, 'utf8')
    } catch {
      continue
    }
    achados.push(...varrerTexto(f, t))
  }
  for (const a of achados) console.error(`${a.arquivo}:${a.linha} ${a.regra}`)
  if (achados.length) process.exit(1)
  console.log(`secret scan ok (${lista.length} files)`)
}
