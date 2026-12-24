import { translate } from './i18n'
import { withTexts } from './lazyTexts'

export const INSTALL_SERVER =
  'curl -fsSL https://raw.githubusercontent.com/broto-chat/broto.chat/main/instalar.sh | sh'

export type AccessWay = 'dominio' | 'tailscale' | 'tunel'

const WAYS: AccessWay[] = ['dominio', 'tailscale', 'tunel']

export const ACCESS_WAYS: { id: AccessWay; nome: string; resumo: string }[] = WAYS.map((id) =>
  withTexts({ id }, { nome: `install.way.${id}.name`, resumo: `install.way.${id}.summary` }),
)

const wayText = (prefix: string) =>
  withTexts({}, Object.fromEntries(WAYS.map((j) => [j, `${prefix}.${j}`]))) as Record<AccessWay, string>

export const INSTALL_BEFORE: Record<AccessWay, string> = wayText('install.before')

const afterOf = (way: AccessWay, where: 'here' | 'app') =>
  translate(`install.after.${way}`, { where: translate(`install.where.${where}`) })

export const INSTALL_AFTER = {} as Record<AccessWay, string>
for (const j of WAYS)
  Object.defineProperty(INSTALL_AFTER, j, { enumerable: true, get: () => afterOf(j, 'here') })

export function validDomain(d: string): boolean {
  const v = d.trim().toLowerCase()
  if (v.length > 253) return false
  const parts = v.split('.')
  return (
    parts.length >= 2 &&
    parts.every((p) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(p)) &&
    /[a-z]/.test(parts.at(-1) ?? '')
  )
}

export function clearDomain(d: string): string {
  const v = d.trim().slice(0, 300)
  const schema = v.indexOf('://')
  const withoutSchema = schema >= 0 && /^[a-z]+$/i.test(v.slice(0, schema)) ? v.slice(schema + 3) : v
  let end = withoutSchema.length
  for (const c of ['/', '?', '#']) {
    const i = withoutSchema.indexOf(c)
    if (i >= 0 && i < end) end = i
  }
  return withoutSchema.slice(0, end).toLowerCase()
}

export type InstallCommand = { antes: string; depois: string } & ({ comando: string } | { erro: string })

export function installCommand(way: AccessWay, domain = ''): InstallCommand {
  const base = { antes: INSTALL_BEFORE[way], depois: INSTALL_AFTER[way] }
  if (way === 'tunel') return { comando: INSTALL_SERVER, ...base }
  if (way === 'tailscale') return { comando: `${INSTALL_SERVER} -s -- --tailscale`, ...base }
  const d = clearDomain(domain)
  if (!validDomain(d)) return { erro: translate('install.domainError'), ...base }
  return { comando: `${INSTALL_SERVER} -s -- --dominio ${d}`, ...base }
}

export function installInstructions(way: AccessWay, domain = ''): string {
  const c = installCommand(way, domain)
  if ('erro' in c) return c.erro
  return [
    translate('install.instructions.intro'),
    '',
    `1. ${c.antes}`,
    `2. ${translate('install.instructions.ssh')}`,
    `3. ${translate('install.instructions.run', { comando: c.comando })}`,
    `4. ${afterOf(way, 'app')}`,
  ].join('\n')
}
