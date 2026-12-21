import {
  GRUPOS_FERRAMENTAS,
  IDS_DE_PROVEDOR,
  type Permissao,
  PROVEDORES,
  simboloDeWorkspaceValido,
  TODAS_PERMISSOES,
} from '@broto/tipos'
import { z } from 'zod'
import type { Contexto } from '../http/contexto'
import { esquemaPoliticaWs, esquemaSso, ssoPublico } from '../http/esquemas'
import { corpo, doWs, ErroPedido } from '../http/pedido'

export function rotas({
  w,
  db,
  avisa,
  motor,
  previas,
  usoDaPessoa,
  leitor,
  permissoes,
  visao,
  doEscopo,
  registraMudancaDaTela,
  exige,
}: Contexto) {
  w.get('/previa', async (c) => {
    const url = c.req.query('url') ?? ''
    if (url.length > 2000) throw new ErroPedido(400, 'Address too long.')
    const previa = await previas.previa(url)
    c.header('cache-control', 'private, max-age=3600')
    return c.json({ previa })
  })

  w.get('/', (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const v = visao(c)
    const l = leitor(c)
    return c.json({
      workspace: { ...ws, ajustes: { ...ws.ajustes, sso: ssoPublico(ws.ajustes.sso, permissoes(c)) } },
      cargo: c.get('cargo'),
      permissoes: [...permissoes(c)],
      escopo: v.escopo,
      membros: db.membros(ws.id),
      setores: v.setores,
      cargosTime: db.cargosTime(ws.id),
      meuUso: usoDaPessoa(ws, p.id),
      agentes: v.agentes,
      conversas: db.conversasDe(ws.id, p.id),
      aprovacoes: db
        .aprovacoes(ws.id, 'pendente')
        .filter((a) => v.ve(a.agenteId))
        .map(l.aprovacao),
      propostas: db.propostas(ws.id, 'aberta').filter((x) => v.ve(x.agenteId)),
      habilidades: doEscopo(c, db.habilidades(ws.id), (h) => h.agenteId),
      conexoes: db.conexoes(ws.id),
      integracoes: db.integracoes(ws.id).map((x) => ({ id: x.id, nome: x.nome })),
      maquinas: db.maquinas(ws.id),
      provedores: PROVEDORES,
      grupos: GRUPOS_FERRAMENTAS,
    })
  })

  w.patch('/', async (c) => {
    exige(c, 'workspace.ajustes')
    const b = await corpo(
      c,
      z.object({
        nome: z.string().trim().min(1).max(80).optional(),
        ajustes: z
          .object({
            autonomia: esquemaPoliticaWs,
            visibilidade: z.enum(['tudo', 'setores', 'proprio']),
            sso: esquemaSso,
            linguagem: z.enum(['simples', 'tecnica']),
            comoFizAberto: z.boolean(),
            cor: z
              .string()
              .regex(/^#[0-9a-fA-F]{6}$/)
              .transform((s) => s.toLowerCase())
              .nullable(),
            simbolo: z
              .string()
              .max(60)
              .refine(
                simboloDeWorkspaceValido,
                'pick a shape and a color from the list (the Broto is for people only)',
              )
              .nullable(),
            logo: z
              .string()
              .max(200_000, 'the logo must be smaller than 150 KB')
              .regex(/^data:image\/(png|jpeg|webp);base64,/, 'use a PNG, JPEG or WebP image')
              .nullable(),
            principalId: z.string().nullable(),
            maquinaPadraoId: z.string().nullable(),
            cerebroPadrao: z
              .object({
                provedor: z.enum(IDS_DE_PROVEDOR),
                modelo: z.string().min(1).max(120),
              })
              .nullable(),
            tetoMensal: z.number().positive().max(1_000_000).nullable(),
            permissoesTodos: z.array(z.enum(TODAS_PERMISSOES as [Permissao, ...Permissao[]])),
            cerebro: z.object({
              tipos: z
                .array(
                  z.object({
                    id: z
                      .string()
                      .trim()
                      .min(1)
                      .max(40)
                      .regex(/^[a-z0-9-]+$/),
                    nome: z.string().trim().min(1).max(60),
                    descricao: z.string().max(200),
                    icone: z.string().max(30),
                    cor: z.string().max(20),
                    secoes: z
                      .array(
                        z.object({ titulo: z.string().trim().min(1).max(80), dica: z.string().max(200) }),
                      )
                      .max(20),
                    escrita: z.enum(['livre', 'revisao', 'pessoas']),
                    revisarDias: z.number().int().min(1).max(3650).nullable(),
                    modelo: z.string().max(40),
                  }),
                )
                .max(60),
              modelos: z.array(z.string().max(40)).max(20),
              nuncaGuardar: z.array(z.string().trim().min(1).max(80)).max(100),
              lerAntes: z.boolean(),
              escreverDepois: z.boolean(),
              orcamento: z.number().int().min(1000).max(40_000),
            }),
            limites: z.object({
              padrao: z.number().positive().max(1_000_000).nullable(),
              porCargo: z.record(z.string().max(60), z.number().positive().max(1_000_000).nullable()),
              porPessoa: z.record(z.string().max(60), z.number().positive().max(1_000_000).nullable()),
              noLimite: z.enum(['parar', 'avisar']),
              aviso80: z.boolean(),
            }),
            precos: z.record(
              z.string().min(1).max(120),
              z.object({ entrada: z.number().min(0).max(1000), saida: z.number().min(0).max(1000) }),
            ),
            fuso: z.string().refine((f) => {
              try {
                new Intl.DateTimeFormat('pt-BR', { timeZone: f })
                return true
              } catch {
                return false
              }
            }, 'invalid time zone'),
          })
          .partial()
          .optional(),
      }),
    )
    if (b.ajustes?.principalId) doWs(db.agente(b.ajustes.principalId), c.get('workspace'))
    if (b.ajustes?.maquinaPadraoId) {
      exige(c, 'maquinas.gerenciar')
      doWs(db.maquina(b.ajustes.maquinaPadraoId), c.get('workspace'))
    }
    if (b.ajustes?.permissoesTodos) exige(c, 'cargos.gerenciar')
    const antes = c.get('workspace')
    const ws = db.atualizaWorkspace(antes.id, b)
    if (b.ajustes?.sso && ws) db.soltaDominiosSso(ws.id, ws.ajustes.sso.dominios)
    const mudou = Object.fromEntries(
      Object.entries(b.ajustes ?? {}).filter(
        ([k, v]) =>
          k !== 'sso' && JSON.stringify(v) !== JSON.stringify(antes.ajustes[k as keyof typeof antes.ajustes]),
      ),
    )
    if (Object.keys(mudou).length)
      registraMudancaDaTela(c, {
        alvoTipo: 'workspace',
        alvoId: antes.id,
        alvoNome: antes.nome,
        acao: 'alterar',
        antes: Object.fromEntries(
          Object.keys(mudou).map((k) => [k, antes.ajustes[k as keyof typeof antes.ajustes]]),
        ),
        depois: mudou,
      })
    if (b.ajustes?.limites || b.ajustes?.permissoesTodos)
      db.registra({
        workspaceId: antes.id,
        tipo: b.ajustes.limites ? 'workspace.limites' : 'workspace.permissoes',
        atorTipo: 'pessoa',
        atorId: c.get('pessoa').id,
        resumo: b.ajustes.limites
          ? 'Changed the usage limits per person'
          : 'Changed what the whole team can do',
        dados: {},
      })
    if (b.ajustes?.permissoesTodos) avisa(antes.id, { tipo: 'membros' })
    if (b.ajustes && 'cor' in b.ajustes && b.ajustes.cor !== (antes.ajustes.cor ?? null))
      avisa(antes.id, { tipo: 'workspace' })
    return c.json(ws)
  })

  w.get('/exportar', (c) => {
    exige(c, 'workspace.ajustes')
    const ws = c.get('workspace')
    const conversas = db.conversasDe(ws.id, c.get('pessoa').id)
    const dados = {
      formato: 'broto.chat/1',
      exportadoEm: new Date().toISOString(),
      workspace: ws,
      membros: db.membros(ws.id),
      agentes: db.agentes(ws.id, true).map((a) => ({ ...a, memorias: db.memorias(a.id) })),
      conversas: conversas.map((cv) => ({ ...cv, mensagens: db.mensagens(cv.id, { limite: 100_000 }) })),
      tarefas: db.tarefas(ws.id),
      rotinas: db.rotinas(ws.id).map(({ token: _, ...r }) => r),
      habilidades: db.habilidades(ws.id),
      wiki: db.paginas(ws.id),
      entregas: db.entregas(ws.id, 100_000),
      cofre: db.cofre(ws.id),
      auditoria: db.eventos(ws.id, 100_000),
    }
    c.header('content-disposition', `attachment; filename="broto-${ws.nome.replace(/[^\w-]+/g, '-')}.json"`)
    return c.json(dados)
  })

  w.delete('/', async (c) => {
    const ws = c.get('workspace')
    if (c.get('cargo') !== 'dono') throw new ErroPedido(403, 'Only an owner can delete the workspace.')
    const b = await corpo(c, z.object({ confirma: z.string() }))
    if (b.confirma.trim() !== ws.nome) throw new ErroPedido(400, 'Type the workspace name to confirm.')
    for (const e of db.execucoes(ws.id, { estados: ['na_fila', 'rodando', 'esperando'], limite: 500 }))
      motor.para(e.id)
    db.apagaWorkspace(ws.id)
    return c.json({ ok: true })
  })
}
