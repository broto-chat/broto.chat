import { createHash } from 'node:crypto'
import type { SsoSettings } from '@broto/types'

export const oidcOrigin = (issuer: string, clientId: string, iss: string) =>
  `${oidcPrefix(issuer, clientId)}${iss}`

export const samlOrigin = (entryPoint: string, certificate: string) =>
  `saml|${entryPoint}|${createHash('sha256').update(certificate.replace(/\s+/g, '')).digest('hex')}`

const oidcPrefix = (issuer: string, clientId: string) => `oidc|${issuer.replace(/\/+$/, '')}|${clientId}|`

const fromCurrentProvider = (sso: SsoSettings, origin: string) =>
  sso.protocolo === 'saml'
    ? origin === samlOrigin(sso.saml.entrada, sso.saml.certificado)
    : origin.startsWith(oidcPrefix(sso.emissor, sso.clienteId))

export const mustConnectAgain = (sso: SsoSettings, account: { origem: string; dona: boolean } | null) => {
  if (!account || fromCurrentProvider(sso, account.origem)) return false
  return !(account.dona && !account.origem)
}
