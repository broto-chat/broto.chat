import { withoutTrailingSlashes } from './trailingSlashes'
import type { Role, SsoSettings } from './workspace'

export type CompanyLoginState = 'never' | 'again' | 'connected'

export type OwnCompanyLogin =
  { available: false } | { available: true; state: CompanyLoginState; required: boolean; provider: string }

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

const providerOf = (s: SsoSettings): string | null => {
  if (s.protocolo === 'saml') {
    const certificate = s.saml.certificado.replace(/\s+/g, '')
    return s.saml.entrada && certificate ? JSON.stringify(['saml', s.saml.entrada, certificate]) : null
  }
  const issuer = withoutTrailingSlashes(s.emissor)
  return issuer && s.clienteId ? JSON.stringify(['oidc', issuer, s.clienteId]) : null
}

export const replacesLoginProvider = (before: SsoSettings, after: SsoSettings): boolean => {
  const old = providerOf(before)
  return old !== null && old !== providerOf(after)
}
