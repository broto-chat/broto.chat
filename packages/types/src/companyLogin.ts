import type { Role, SsoSettings } from './workspace'

export const mayChangeCompanyLogin = (role: Role | null): boolean => role === 'owner' || role === 'admin'

const connectionOf = (s: SsoSettings) =>
  JSON.stringify([
    s.ativo,
    s.protocolo,
    s.emissor,
    s.clienteId,
    s.saml.entrada,
    s.saml.emissor,
    s.saml.certificado,
    [...new Set(s.dominios)].sort(),
  ])

export const changesCompanyLogin = (before: SsoSettings, after: SsoSettings): boolean =>
  connectionOf(before) !== connectionOf(after)
