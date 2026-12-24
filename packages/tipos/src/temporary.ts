import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const pastaTemporaria = (prefixo = 'broto-') => mkdtempSync(join(tmpdir(), prefixo))
