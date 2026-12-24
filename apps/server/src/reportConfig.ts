import type { Config } from '@broto/config'
import { withoutPersonalData } from './observability'

type Shown = 'text' | 'address'

const SHOWN: Partial<Record<keyof Config, Shown>> = {
  NODE_ENV: 'text',
  PORT: 'text',
  HOST: 'text',
  PUBLIC_URL: 'address',
  ENDERECO_INTERNO: 'address',
  CANAL: 'text',
  DATA_DIR: 'text',
  MAQUINA_BIN: 'text',
  MAQUINA_ESPERA_S: 'text',
  WEB_DIR: 'text',
  OPENAI_BASE_URL: 'address',
  VOZ_URL: 'address',
  VOZ_MODELO: 'text',
  OLLAMA_URL: 'address',
  CLAUDE_BIN: 'text',
  CODEX_BIN: 'text',
  SMTP_URL: 'address',
  TRUST_PROXY: 'text',
  LOG_NIVEL: 'text',
  LOG_FORMATO: 'text',
  LIMITE_TENTATIVAS: 'text',
  LIMITE_JANELA_S: 'text',
  MAX_CONTAS_IA: 'text',
  CONTAS_IA_REDE_PRIVADA: 'text',
  ENTRAR_NESTE_COMPUTADOR: 'text',
  CONEXOES_STDIO: 'text',
  BROTO_INSTALACAO: 'text',
  MEMORIA_EMBEDDINGS: 'text',
  MEMORIA_EMBEDDING_MODELO: 'text',
  CADASTRO_ABERTO: 'text',
  EXECUCOES_SIMULTANEAS: 'text',
  COMANDO_TIMEOUT_S: 'text',
  COMANDO_MAX_SAIDA_KB: 'text',
  PROVEDOR_REPETICOES: 'text',
  PROVEDOR_RECUO_MS: 'text',
  PROVEDOR_RECUO_MAX_MS: 'text',
  FERRAMENTAS_LIMITE: 'text',
  AGENDADOR_MS: 'text',
}

const SET = '[definido]'

function onlyHost(address: string): string {
  try {
    const u = new URL(address)
    return u.host ? `${u.protocol}//${u.host}` : SET
  } catch {
    return SET
  }
}

const empty = (value: unknown) =>
  value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length)

export function reportConfig(cfg: Config): Record<string, string | number | boolean | null> {
  const output: Record<string, string | number | boolean | null> = {}
  for (const [name, value] of Object.entries(cfg)) {
    const shown = Object.hasOwn(SHOWN, name) ? SHOWN[name as keyof Config] : undefined
    if (empty(value)) output[name] = null
    else if (!shown) output[name] = SET
    else if (typeof value === 'number' || typeof value === 'boolean') output[name] = value
    else output[name] = shown === 'address' ? onlyHost(String(value)) : withoutPersonalData(String(value))
  }
  return output
}
