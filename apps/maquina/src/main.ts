#!/usr/bin/env bun
import { spawn } from 'node:child_process'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { redige } from '@broto/tipos'
import { restauraSeTravou } from './atualiza'
import { conectaMaquina } from './conecta'

const { values } = parseArgs({
  options: {
    servidor: { type: 'string' },
    token: { type: 'string' },
    raiz: { type: 'string' },
    computador: { type: 'boolean' },
  },
})
const servidor = values.servidor ?? process.env.BROTO_SERVIDOR
const token = values.token ?? process.env.BROTO_TOKEN
if (!servidor || !token) {
  console.error('uso: broto-maquina --servidor <endereço> --token <token>')
  process.exit(1)
}
const raiz = values.raiz ?? process.env.BROTO_RAIZ ?? join(homedir(), '.broto-maquina')
const rodaSobOSystemd = Boolean(process.env.INVOCATION_ID)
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
  restauraSeTravou(arquivoDoPrograma, (s) => console.log(`[broto-maquina] ${redige(s)}`))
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
  log: (s) => console.log(`[broto-maquina] ${redige(s)}`),
})
const sai = () => {
  m.para()
  process.exit(0)
}
process.on('SIGINT', sai)
process.on('SIGTERM', sai)
