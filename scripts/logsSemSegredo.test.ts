import { describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

/**
 * Revisão de logs (#224, ADR 0011): todo console.* do servidor, do motor, da máquina e do banco
 * que escreve texto montado (`${...}`, `.message`, erro cru) passa por redige/descreveErro/
 * argsSemSegredo/urlSemSegredo. Chamada nova que quebre isto falha aqui.
 */
const RAIZ = join(import.meta.dir, '..')
const PASTAS = ['apps/server/src', 'apps/maquina/src', 'packages/motor/src', 'packages/db/src']
const SEGURO = /\b(redige|descreveErro|argsSemSegredo|urlSemSegredo|logaBruto)\(/
// o que se sabe que não é segredo: caminho de dados, porta, texto da própria linha de comando
const PERMITIDOS: RegExp[] = [
  /backup ready at \$\{destino\}/,
  /backup failed: \$\{e instanceof Error/,
  /backup ready, but it could not be recorded: \$\{e instanceof Error/,
  /broto\.chat at http:\/\/localhost:\$\{servidor\.port\}/,
  // broto-servidor segredo-trocar (ADR 0079): só porta, caminhos, contagens e mensagens fixas do ErroTroca
  /The server is running on port \$\{porta\}/,
  /Backup before the swap: \$\{r\.copia\}/,
  /Re-encrypted: \$\{r\.cofre\} vault items/,
  /New secret saved in \$\{r\.guardadoEm\}/,
  /Keep the old secret until you check/,
  /e instanceof ErroTroca \? e\.message/,
  /@uso \$\{JSON\.stringify\(\{ agente, acao, em: Date\.now\(\) \}\)\}/,
]

function arquivos(dir: string): string[] {
  const fora: string[] = []
  for (const nome of readdirSync(dir)) {
    const p = join(dir, nome)
    if (statSync(p).isDirectory()) fora.push(...arquivos(p))
    else if (p.endsWith('.ts') && !p.endsWith('.test.ts')) fora.push(p)
  }
  return fora
}

describe('logs sem segredo (#224)', () => {
  test('console.* com texto montado passa por redação', () => {
    const furos: string[] = []
    for (const pasta of PASTAS) {
      for (const arq of arquivos(join(RAIZ, pasta))) {
        const linhas = readFileSync(arq, 'utf8').split('\n')
        linhas.forEach((linha, i) => {
          if (!/\bconsole\.(log|error|warn|info|debug)\(/.test(linha)) return
          const trecho = linhas.slice(i, i + 4).join(' ')
          const montado = /\$\{|\.message|, (e|err|erro|error)\b/.test(trecho)
          if (!montado || SEGURO.test(trecho) || PERMITIDOS.some((r) => r.test(trecho))) return
          furos.push(`${relative(RAIZ, arq)}:${i + 1}: ${linha.trim()}`)
        })
      }
    }
    expect(furos).toEqual([])
  })

  test('o teste enxerga um furo (sanidade)', () => {
    const linha = "console.error('falhou:', e.message)"
    expect(/\bconsole\.(log|error|warn|info|debug)\(/.test(linha)).toBe(true)
    expect(/\$\{|\.message|, (e|err|erro|error)\b/.test(linha)).toBe(true)
    expect(SEGURO.test(linha)).toBe(false)
  })
})
