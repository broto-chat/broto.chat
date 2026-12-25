import { afterAll } from 'bun:test'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { abreRodada } from './test-round'

process.env.CLAUDE_CONFIG_DIR = join(tmpdir(), 'broto-tests-signed-out-claude')

afterAll(abreRodada(tmpdir()).fecha)
