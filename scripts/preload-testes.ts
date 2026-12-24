import { afterAll } from 'bun:test'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { abreRodada } from './rodada-de-testes'

process.env.CLAUDE_CONFIG_DIR = join(tmpdir(), 'broto-tests-signed-out-claude')

afterAll(abreRodada(tmpdir()).fecha)
