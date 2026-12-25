import { nomeDeHabilidade } from '@broto/engine'
import {
  type ActionCategory,
  BROTO_COLORS,
  BROTO_EXPRESSIONS,
  BROTO_HATS,
  DEFAULT_SSO,
  englishGroupKeys,
  englishRuleTarget,
  englishValue,
  inLanguage,
  type Permission,
  PROVIDER_IDS,
  type Routine,
  type SsoSettings,
  type ValueField,
  type WorkspaceLanguage,
} from '@broto/types'
import { describeWhen } from '@broto/types/cron'
import { z } from 'zod'
import { RequestError } from './request'

export const listAcceptingOld = <const T extends readonly [string, ...string[]]>(
  field: ValueField,
  values: T,
) => z.preprocess((v) => englishValue(field, v), z.enum(values))

export const name = z.string().trim().min(1).max(80)

export const withoutSecret = (r: Routine) => ({ ...r, token: null })

export const withDescription = <T extends { quando: string; gatilho?: string }>(
  r: T,
  language: WorkspaceLanguage,
) => ({ ...r, descricao: inLanguage(language, () => describeWhen(r)) })

export const triggerToken = () =>
  Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString('base64url')
export const MODE = z.enum(['tudo', 'escrita', 'arriscado', 'automatico', 'autonomo'])
export const policySchema = z.object({
  modo: MODE.nullable(),
  regras: z
    .array(
      z.object({
        alvo: z
          .string()
          .max(140)
          .regex(/^(cat:[a-z]+|ferramenta:[\w.:-]+)$/)
          .transform(englishRuleTarget) as z.ZodType<`cat:${ActionCategory}` | `ferramenta:${string}`>,
        decisao: z.enum(['permitir', 'perguntar', 'negar']),
      }),
    )
    .max(100),
  temporario: z.object({ modo: MODE, ate: z.number().int().positive() }).nullable(),
})
export const wsPolicySchema = policySchema.extend({
  modo: MODE,
  teto: MODE,
  expiraEm: z
    .number()
    .int()
    .min(5)
    .max(60 * 24 * 30)
    .nullable(),
  verificador: z.enum(['regras', 'modelo']).optional(),
})

export const ssoSchema = z.object({
  ativo: z.boolean(),
  emissor: z.union([z.literal(''), z.url().max(300)]),
  clienteId: z.string().trim().max(300),
  dominios: z
    .array(
      z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^[a-z0-9.-]+\.[a-z]{2,}$/),
    )
    .max(20),
  exigir: z.boolean(),
  provisionar: z.boolean(),
  cargoPadrao: listAcceptingOld('members.role', ['admin', 'member']),
  grupos: z
    .array(
      z.object({
        grupo: z.string().trim().min(1).max(200),
        cargoTimeId: z.string().nullable(),
        setorId: z.string().nullable(),
      }),
    )
    .max(100),
  protocolo: z.enum(['oidc', 'saml']).default('oidc'),
  saml: z
    .object({
      entrada: z.union([z.literal(''), z.url().max(500)]),
      emissor: z.string().trim().max(300),
      certificado: z.string().trim().max(10_000),
    })
    .default({ entrada: '', emissor: '', certificado: '' }),
  scim: z.boolean().default(false),
})

export function publicSso(s: SsoSettings, permissionSet: Set<Permission>): SsoSettings {
  if (permissionSet.has('workspace.ajustes')) return s
  return { ...DEFAULT_SSO, ativo: s.ativo, dominios: s.dominios, exigir: s.exigir, protocolo: s.protocolo }
}

export const agentSchema = z.object({
  nome: name,
  funcao: z.string().trim().max(120).default(''),
  cor: z.enum(BROTO_COLORS).default('ouro'),
  expressao: z.enum(BROTO_EXPRESSIONS).optional(),
  chapeu: z.enum(BROTO_HATS).optional(),
  instrucoes: z.string().max(40_000).default(''),
  provedor: z.enum(PROVIDER_IDS).default('demo'),
  modelo: z.string().trim().min(1).max(120).default('demo'),
  esforco: listAcceptingOld('agents.effort', ['low', 'medium', 'high']).default('medium'),
  acessos: z
    .record(z.string(), listAcceptingOld('agents.access', ['none', 'read', 'write']))
    .transform(englishGroupKeys)
    .optional(),
  reserva: z
    .object({
      provedor: z.enum(PROVIDER_IDS),
      modelo: z.string().trim().min(1).max(120),
    })
    .nullable()
    .optional(),
  maquinaId: z.string().nullable().optional(),
  setorId: z.string().nullable().optional(),
  respondeA: z.string().nullable().optional(),
  responsavelId: z.string().nullable().optional(),
  quemFala: z
    .object({
      todos: z.boolean(),
      cargos: z.array(z.string().max(60)).max(100),
      pessoas: z.array(z.string().max(60)).max(500),
    })
    .optional(),
  pausado: z.boolean().optional(),
  modeloReserva: z
    .array(
      z.object({
        provedor: z.enum(PROVIDER_IDS),
        modelo: z.string().trim().min(1).max(120),
        contaId: z.string().max(80).nullable().optional(),
      }),
    )
    .max(3)
    .optional(),
  politicaTroca: listAcceptingOld('agents.switch_policy', ['ask', 'automatic', 'never']).optional(),
  contaIaId: z.string().max(80).nullable().optional(),
  somenteLocal: z.boolean().optional(),
  limiteMensal: z.number().positive().max(1_000_000).nullable().optional(),
  limiteExecucoes: z.number().int().positive().max(10_000_000).nullable().optional(),
  sitesLiberados: z
    .array(
      z
        .string()
        .trim()
        .min(1)
        .max(253)
        .regex(/^(\*\.)?[a-z0-9.-]+$/i, 'use only the domain, like github.com'),
    )
    .max(200)
    .nullable()
    .optional(),
})

export const LOCAL_PROVIDERS = ['ollama', 'demo']
export function validateLocalOnly(
  provider: string,
  reserve: { provedor: string } | null | undefined,
  reserveModel: { provedor: string }[] = [],
) {
  if (
    !LOCAL_PROVIDERS.includes(provider) ||
    (reserve && !LOCAL_PROVIDERS.includes(reserve.provedor)) ||
    reserveModel.some((m) => !LOCAL_PROVIDERS.includes(m.provedor))
  ) {
    throw new RequestError(
      400,
      'A local-only agent can only use a local provider, including as the fallback.',
    )
  }
}

export function validateReserveModel(
  list: { provedor: string; modelo: string; contaId?: string | null }[] | undefined,
) {
  const seen = new Set<string>()
  for (const m of list ?? []) {
    const k = `${m.contaId ?? ''}|${m.provedor}|${m.modelo}`
    if (seen.has(k)) throw new RequestError(400, 'Duplicate fallback: each model can be listed only once.')
    seen.add(k)
  }
}

export const skillSchema = z.object({
  nome: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .transform((n) => nomeDeHabilidade(n))
    .refine((n) => n.length > 0, 'invalid name'),
  titulo: z.string().trim().min(1).max(120),
  descricao: z.string().trim().max(300).default(''),
  instrucao: z.string().trim().min(1).max(20_000),
  agenteId: z.string().nullable().default(null),
})
