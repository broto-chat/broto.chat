import { descreve, nomeDeHabilidade } from '@broto/motor'
import {
  type AjustesSso,
  type CampoDeValor,
  type CategoriaAcao,
  CHAPEUS_BROTO,
  CORES_BROTO,
  descreveQuandoGithub,
  EXPRESSOES_BROTO,
  IDS_DE_PROVEDOR,
  type Permissao,
  type Rotina,
  SSO_PADRAO,
  valorEmIngles,
} from '@broto/tipos'
import { z } from 'zod'
import { ErroPedido } from './pedido'

export const enumeraAceitandoAntigo = <const T extends readonly [string, ...string[]]>(
  campo: CampoDeValor,
  valores: T,
) => z.preprocess((v) => valorEmIngles(campo, v), z.enum(valores))

export const nome = z.string().trim().min(1).max(80)

export const semSegredo = (r: Rotina) => ({ ...r, token: null })

export const comDescricao = <T extends { quando: string; gatilho?: string }>(r: T) => ({
  ...r,
  descricao:
    r.gatilho === 'webhook'
      ? 'when the address is called'
      : r.gatilho === 'github'
        ? descreveQuandoGithub(r.quando)
        : r.quando === 'once'
          ? 'once'
          : descreve(r.quando),
})

export const tokenDeGatilho = () =>
  Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString('base64url')
export const MODO = z.enum(['tudo', 'escrita', 'arriscado', 'automatico', 'autonomo'])
export const esquemaPolitica = z.object({
  modo: MODO.nullable(),
  regras: z
    .array(
      z.object({
        alvo: z
          .string()
          .max(140)
          .regex(/^(cat:[a-z]+|ferramenta:[\w.:-]+)$/) as z.ZodType<
          `cat:${CategoriaAcao}` | `ferramenta:${string}`
        >,
        decisao: z.enum(['permitir', 'perguntar', 'negar']),
      }),
    )
    .max(100),
  temporario: z.object({ modo: MODO, ate: z.number().int().positive() }).nullable(),
})
export const esquemaPoliticaWs = esquemaPolitica.extend({
  modo: MODO,
  teto: MODO,
  expiraEm: z
    .number()
    .int()
    .min(5)
    .max(60 * 24 * 30)
    .nullable(),
  verificador: z.enum(['regras', 'modelo']).optional(),
})

export const esquemaSso = z.object({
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
  cargoPadrao: enumeraAceitandoAntigo('members.role', ['admin', 'member']),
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

export function ssoPublico(s: AjustesSso, perms: Set<Permissao>): AjustesSso {
  if (perms.has('workspace.ajustes')) return s
  return { ...SSO_PADRAO, ativo: s.ativo, dominios: s.dominios, exigir: s.exigir, protocolo: s.protocolo }
}

export const esquemaAgente = z.object({
  nome,
  funcao: z.string().trim().max(120).default(''),
  cor: z.enum(CORES_BROTO).default('ouro'),
  expressao: z.enum(EXPRESSOES_BROTO).optional(),
  chapeu: z.enum(CHAPEUS_BROTO).optional(),
  instrucoes: z.string().max(40_000).default(''),
  provedor: z.enum(IDS_DE_PROVEDOR).default('demo'),
  modelo: z.string().trim().min(1).max(120).default('demo'),
  esforco: enumeraAceitandoAntigo('agents.effort', ['low', 'medium', 'high']).default('medium'),
  acessos: z.record(z.string(), z.enum(['nenhum', 'ler', 'escrever'])).optional(),
  reserva: z
    .object({
      provedor: z.enum(IDS_DE_PROVEDOR),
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
        provedor: z.enum(IDS_DE_PROVEDOR),
        modelo: z.string().trim().min(1).max(120),
        contaId: z.string().max(80).nullable().optional(),
      }),
    )
    .max(3)
    .optional(),
  politicaTroca: enumeraAceitandoAntigo('agents.switch_policy', ['ask', 'automatic', 'never']).optional(),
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

export const PROVEDORES_LOCAIS = ['ollama', 'demo']
export function validaSomenteLocal(
  provedor: string,
  reserva: { provedor: string } | null | undefined,
  modeloReserva: { provedor: string }[] = [],
) {
  if (
    !PROVEDORES_LOCAIS.includes(provedor) ||
    (reserva && !PROVEDORES_LOCAIS.includes(reserva.provedor)) ||
    modeloReserva.some((m) => !PROVEDORES_LOCAIS.includes(m.provedor))
  ) {
    throw new ErroPedido(400, 'A local-only agent can only use a local provider, including as the fallback.')
  }
}

export function validaModeloReserva(
  lista: { provedor: string; modelo: string; contaId?: string | null }[] | undefined,
) {
  const vistos = new Set<string>()
  for (const m of lista ?? []) {
    const k = `${m.contaId ?? ''}|${m.provedor}|${m.modelo}`
    if (vistos.has(k)) throw new ErroPedido(400, 'Duplicate fallback: each model can be listed only once.')
    vistos.add(k)
  }
}

export const esquemaHabilidade = z.object({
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
