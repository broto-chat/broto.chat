import type { VersaoClaudeCode } from '@broto/tipos/versoes'
import { pede } from './api'

export const claudeCode = {
  versao: (ws: string) => pede<VersaoClaudeCode>('GET', `/w/${ws}/claude-code/version`),
  atualiza: (ws: string) => pede<VersaoClaudeCode>('POST', `/w/${ws}/claude-code/update`),
}
