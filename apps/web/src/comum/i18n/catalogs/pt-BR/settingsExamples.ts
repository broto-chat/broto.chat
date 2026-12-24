import type { settingsExamples as en } from '../en/settingsExamples'

export const settingsExamples: Record<keyof typeof en, string> = {
  'settings.example.localModel': 'llama3.2',
  'settings.example.tunnel': 'https://broto.minhaempresa.com',
  'settings.example.samlIssuer': 'http://www.okta.com/exk…',
  'settings.example.pem': '-----BEGIN CERTIFICATE-----',
  'settings.example.oidcIssuer': 'https://login.microsoftonline.com/<tenant>/v2.0',
}
