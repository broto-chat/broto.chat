import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

export const PREFIXO_DA_RODADA = 'broto-testes-'

const CHAVES = ['TMPDIR', 'TMP', 'TEMP'] as const

const vivo = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM'
  }
}

export const rodadasMortas = (nomes: string[], estaVivo: (pid: number) => boolean) =>
  nomes.filter((nome) => {
    const pid = new RegExp(`^${PREFIXO_DA_RODADA}(\\d+)-`).exec(nome)?.[1]
    return pid !== undefined && !estaVivo(Number(pid))
  })

export function abreRodada(base: string, estaVivo = vivo) {
  for (const nome of rodadasMortas(readdirSync(base), estaVivo))
    rmSync(join(base, nome), { recursive: true, force: true })
  const pasta = mkdtempSync(join(base, `${PREFIXO_DA_RODADA}${process.pid}-`))
  const antes = CHAVES.map((chave) => [chave, process.env[chave]] as const)
  for (const chave of CHAVES) process.env[chave] = pasta
  const fecha = () => {
    for (const [chave, valor] of antes) {
      if (valor === undefined) delete process.env[chave]
      else process.env[chave] = valor
    }
    rmSync(pasta, { recursive: true, force: true })
  }
  return { pasta, fecha }
}
