#!/usr/bin/env bun
import { spawn } from 'node:child_process'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { describeError, redact, screenLanguage } from '@broto/types'
import { restauraSeTravou } from './atualiza'
import { conectaMaquina } from './conecta'
import { defineIdioma, t } from './i18n'
import { gravaErro } from './registroErros'

const { values } = parseArgs({
  options: {
    servidor: { type: 'string' },
    token: { type: 'string' },
    raiz: { type: 'string' },
    computador: { type: 'boolean' },
    idioma: { type: 'string' },
  },
})
defineIdioma(screenLanguage(values.idioma ?? Intl.DateTimeFormat().resolvedOptions().locale))
const servidor = values.servidor ?? process.env.BROTO_SERVIDOR
const token = values.token ?? process.env.BROTO_TOKEN
if (!servidor || !token) {
  console.error(t('usage'))
  process.exit(1)
}
const raiz = values.raiz ?? process.env.BROTO_RAIZ ?? join(homedir(), '.broto-maquina')
const rodaSobOSystemd = Boolean(process.env.INVOCATION_ID)
process.on('uncaughtException', (e) => {
  gravaErro(raiz, 'exception', e)
  console.error(`[broto-maquina] unhandled error, exiting: ${describeError(e)}`)
  process.exit(1)
})
process.on('unhandledRejection', (e) => {
  gravaErro(raiz, 'rejection', e)
  console.error(`[broto-maquina] unhandled rejection: ${describeError(e)}`)
})
const arquivoDoPrograma = process.argv[1]
const programaBaixadoDoServidor = arquivoDoPrograma?.endsWith('maquina.js') === true
const reinicia = () => {
  if (!rodaSobOSystemd)
    spawn(process.argv[0] ?? 'bun', process.argv.slice(1), {
      detached: true,
      stdio: 'inherit',
    }).unref()
  process.exit(0)
}
if (
  programaBaixadoDoServidor &&
  restauraSeTravou(arquivoDoPrograma, (s) => console.log(`[broto-maquina] ${redact(s)}`))
)
  reinicia()
const m = conectaMaquina({
  servidor,
  token,
  raiz,
  computador: Boolean(values.computador),
  usa: (agente, acao) => console.log(`@uso ${JSON.stringify({ agente, acao, em: Date.now() })}`),
  atualiza: programaBaixadoDoServidor
    ? {
        arquivo: arquivoDoPrograma,
        reinicia: () => {
          m.para()
          reinicia()
        },
      }
    : undefined,
  log: (s) => console.log(`[broto-maquina] ${redact(s)}`),
})
const sai = () => {
  m.para()
  process.exit(0)
}
process.on('SIGINT', sai)
process.on('SIGTERM', sai)
