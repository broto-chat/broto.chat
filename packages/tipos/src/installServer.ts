import { traduz } from './i18n'
import { comTextos } from './textosLazy'

export const INSTALAR_SERVIDOR =
  'curl -fsSL https://raw.githubusercontent.com/broto-chat/broto.chat/main/instalar.sh | sh'

export type JeitoDeAcesso = 'dominio' | 'tailscale' | 'tunel'

const JEITOS: JeitoDeAcesso[] = ['dominio', 'tailscale', 'tunel']

export const JEITOS_DE_ACESSO: { id: JeitoDeAcesso; nome: string; resumo: string }[] = JEITOS.map((id) =>
  comTextos({ id }, { nome: `install.way.${id}.name`, resumo: `install.way.${id}.summary` }),
)

const textoDosJeitos = (prefixo: string) =>
  comTextos({}, Object.fromEntries(JEITOS.map((j) => [j, `${prefixo}.${j}`]))) as Record<
    JeitoDeAcesso,
    string
  >

export const ANTES_DE_INSTALAR: Record<JeitoDeAcesso, string> = textoDosJeitos('install.before')

const depoisDe = (jeito: JeitoDeAcesso, onde: 'here' | 'app') =>
  traduz(`install.after.${jeito}`, { where: traduz(`install.where.${onde}`) })

export const DEPOIS_DE_INSTALAR = {} as Record<JeitoDeAcesso, string>
for (const j of JEITOS)
  Object.defineProperty(DEPOIS_DE_INSTALAR, j, { enumerable: true, get: () => depoisDe(j, 'here') })

export function dominioValido(d: string): boolean {
  const v = d.trim().toLowerCase()
  if (v.length > 253) return false
  const partes = v.split('.')
  return (
    partes.length >= 2 &&
    partes.every((p) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(p)) &&
    /[a-z]/.test(partes.at(-1) ?? '')
  )
}

export function limpaDominio(d: string): string {
  const v = d.trim().slice(0, 300)
  const esquema = v.indexOf('://')
  const semEsquema = esquema >= 0 && /^[a-z]+$/i.test(v.slice(0, esquema)) ? v.slice(esquema + 3) : v
  let fim = semEsquema.length
  for (const c of ['/', '?', '#']) {
    const i = semEsquema.indexOf(c)
    if (i >= 0 && i < fim) fim = i
  }
  return semEsquema.slice(0, fim).toLowerCase()
}

export type ComandoDeInstalar = { antes: string; depois: string } & ({ comando: string } | { erro: string })

export function comandoDeInstalar(jeito: JeitoDeAcesso, dominio = ''): ComandoDeInstalar {
  const base = { antes: ANTES_DE_INSTALAR[jeito], depois: DEPOIS_DE_INSTALAR[jeito] }
  if (jeito === 'tunel') return { comando: INSTALAR_SERVIDOR, ...base }
  if (jeito === 'tailscale') return { comando: `${INSTALAR_SERVIDOR} -s -- --tailscale`, ...base }
  const d = limpaDominio(dominio)
  if (!dominioValido(d)) return { erro: traduz('install.domainError'), ...base }
  return { comando: `${INSTALAR_SERVIDOR} -s -- --dominio ${d}`, ...base }
}

export function instrucoesDeInstalar(jeito: JeitoDeAcesso, dominio = ''): string {
  const c = comandoDeInstalar(jeito, dominio)
  if ('erro' in c) return c.erro
  return [
    traduz('install.instructions.intro'),
    '',
    `1. ${c.antes}`,
    `2. ${traduz('install.instructions.ssh')}`,
    `3. ${traduz('install.instructions.run', { comando: c.comando })}`,
    `4. ${depoisDe(jeito, 'app')}`,
  ].join('\n')
}
