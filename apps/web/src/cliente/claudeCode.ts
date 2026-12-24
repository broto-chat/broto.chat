import type { ClaudeCodeVersion } from '@broto/types/versions'
import { pede } from './api'

export const claudeCode = {
  versao: (ws: string) => pede<ClaudeCodeVersion>('GET', `/w/${ws}/claude-code/version`),
  atualiza: (ws: string) => pede<ClaudeCodeVersion>('POST', `/w/${ws}/claude-code/update`),
}
