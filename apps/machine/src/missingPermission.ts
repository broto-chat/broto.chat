import type { MacPermission } from '@broto/types'
import { t } from './i18n'

export class MissingPermission extends Error {
  constructor(readonly permissao: MacPermission) {
    super(t(permissao === 'tela' ? 'mac.screenRecording' : 'mac.accessibility'))
  }
}

export const isAccessibilityRefusal = (message: string) => /not allowed|-1719|assistive/i.test(message)

export const permissionOf = (error: unknown) =>
  error instanceof MissingPermission ? error.permissao : undefined
