import { mascaraValores } from '@broto/tipos'
import { confereConsulta, consultaSoLeitura, formataLinhas } from '../bancoLeitura'
import { comTunelSePreciso } from '../tunelDoBanco'
import {
  type Contexto,
  comFoto,
  conv,
  descrevePagina,
  type Ferramenta,
  foto,
  itemDoCofre,
  maquinaLivre,
  naPagina,
  obj,
  siteLiberado,
  str,
  texto,
  valorDoCofre,
} from './comum'

export function hostDoSite(site: string) {
  return site
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/[/?#].*$/, '')
    .replace(/:\d+$/, '')
    .replace(/^\*\./, '')
}

async function confereSiteDoItem(ctx: Contexto, nome: string, site: string) {
  let url = ''
  try {
    url = (await naPagina(ctx, { acao: 'ler' })).pagina.url
  } catch {
    throw new Error(`could not check the site of the open page; "${nome}" only works on ${site}`)
  }
  if (!siteLiberado([site], url))
    throw new Error(`"${nome}" only works on ${site}; the open page is a different one`)
}

export const ORDEM = 11

export const ferramentas: Ferramenta[] = [
  {
    nome: 'cofre_listar',
    grupo: 'cofre',
    nivel: 'ler',
    descricao: 'Lists the vault logins and keys you can use (names only; you never see the values).',
    parametros: obj({}),
    risco: () => 'baixo',
    titulo: () => 'See what is in the vault',
    async executa(ctx) {
      const itens = ctx.db
        .cofre(ctx.agente.workspaceId)
        .filter((i) => !i.agentes || i.agentes.includes(ctx.agente.id))
        .filter((i) => !i.expiraEm || i.expiraEm > Date.now())
      if (!itens.length) return 'The vault is empty for you.'
      return itens
        .map((i) =>
          i.tipo === 'login'
            ? `- login "${i.nome}": ${i.site}, user ${i.usuario}`
            : `- key ${i.nome}${i.descricao ? `: ${i.descricao}` : ''} (use it in rodar_comando with segredos: ["${i.nome}"])`,
        )
        .join('\n')
    },
  },
  {
    nome: 'cofre_digitar',
    grupo: 'cofre',
    nivel: 'ler',
    descricao:
      'Puts the user or the password of a vault login (or the value of a key) into a field, without you seeing the value. ' +
      'With campo_da_pagina (the label, the placeholder or a CSS selector, like "Password" or "#password"), it fills in directly in the browser, and only on the login site page. Password and key require campo_da_pagina; only the user can be typed where the cursor is. ' +
      'Always use this for passwords: navegador_preencher and tela_digitar never receive a password.',
    parametros: obj(
      {
        nome: str('name of the vault item'),
        campo: { type: 'string', enum: ['usuario', 'senha'], description: 'what to put (keys: senha)' },
        campo_da_pagina: str(
          'label, placeholder or selector of the field in the browser (required for password and key)',
        ),
        enviar: { type: 'boolean', description: 'with campo_da_pagina, submit the form afterwards' },
      },
      ['nome', 'campo'],
    ),
    risco: () => 'medio',
    titulo: (a) =>
      `Put ${a.campo === 'usuario' ? 'the user' : 'the password'} of "${texto(a.nome)}"${texto(a.campo_da_pagina) ? ` in "${texto(a.campo_da_pagina).slice(0, 30)}"` : ''}${a.enviar ? ' and submit' : ''}`,
    async executa(ctx, a) {
      const it = itemDoCofre(ctx, texto(a.nome))
      const site = it.tipo === 'login' ? hostDoSite(it.site ?? '') : ''
      const alvo = texto(a.campo_da_pagina).trim()
      if (!alvo && (a.campo !== 'usuario' || it.tipo !== 'login'))
        throw new Error(
          'password and key only go in with campo_da_pagina (the label or selector of the password field); there is no blind typing',
        )
      if (!alvo) await maquinaLivre(ctx, { semEsperar: true })
      if (it.tipo === 'login') {
        if (!site)
          throw new Error(`"${it.nome}" has no site in the vault; ask a person to add the login site`)
        await confereSiteDoItem(ctx, it.nome, site)
      }
      const valor = a.campo === 'usuario' && it.tipo === 'login' ? it.usuario : await valorDoCofre(ctx, it.id)
      const qual = a.campo === 'usuario' ? 'the user' : 'the password'
      if (alvo) {
        const tipo = a.campo === 'usuario' ? 'usuario' : 'senha'
        const r = await naPagina(ctx, {
          acao: 'preencher',
          alvo,
          texto: valor,
          enviar: Boolean(a.enviar),
          campo: tipo,
          ...(site ? { site } : {}),
        })
        const esconde = mascaraValores([valor], 3)
        const resposta = `Put ${qual} of "${it.nome}" in the field "${alvo}"${a.enviar ? ' and submitted' : ''}.\n\n${esconde(descrevePagina(r.pagina, 2000))}`
        return tipo === 'senha' ? resposta : comFoto(ctx, resposta)
      }
      const m = await maquinaLivre(ctx, { semEsperar: true })
      await m.central.pede(m.id, { tipo: 'teclado', agente: ctx.agente.id, ...conv(ctx), texto: valor })
      return foto(ctx, `Typed ${qual} of "${it.nome}".`)
    },
  },
  {
    nome: 'banco_consultar',
    grupo: 'cofre',
    nivel: 'escrever',
    descricao:
      'Queries a Postgres database whose address (postgres://user:password@host:5432/database) is in the vault, without seeing the address. ' +
      'Read only: one statement at a time (SELECT, WITH, TABLE, VALUES, EXPLAIN or SHOW), in a READ ONLY transaction with a 15 s limit and up to 200 rows. ' +
      "To list the tables: SELECT table_schema, table_name FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog', 'information_schema'). " +
      'Filter and aggregate in SQL instead of fetching everything. If the database is not in the vault, ask with cofre_pedir.',
    parametros: obj(
      {
        nome: str('name of the vault item holding the database address'),
        sql: str('the query, a single statement'),
      },
      ['nome', 'sql'],
    ),
    risco: () => 'baixo',
    titulo: (a) => `Query ${texto(a.nome)}: ${texto(a.sql).replace(/\s+/g, ' ').slice(0, 120)}`,
    deFora: (a) => `database ${texto(a.nome)}`,
    async executa(ctx, a) {
      const conferida = confereConsulta(texto(a.sql))
      if (!conferida.ok) throw new Error(conferida.motivo)
      const it = itemDoCofre(ctx, texto(a.nome))
      if (it.tipo !== 'chave')
        throw new Error(`"${it.nome}" is a site login; the database address goes in the vault as a key`)
      const r = await comTunelSePreciso(
        await valorDoCofre(ctx, it.id),
        (nome) => valorDoCofre(ctx, itemDoCofre(ctx, nome).id),
        (endereco) => consultaSoLeitura(endereco, texto(a.sql), ctx.sinal ? { sinal: ctx.sinal } : {}),
      )
      return formataLinhas(r.linhas, r.cortadas)
    },
  },
  {
    nome: 'cofre_pedir',
    grupo: 'cofre',
    nivel: 'ler',
    pedePessoa: true,
    descricao:
      'Asks a person for a login or a key that is not in the vault yet (check first with cofre_listar). They type it on a card in the conversation, the value goes straight to the vault and you never see it. Then use it with cofre_digitar or in the segredos of rodar_comando.',
    parametros: obj(
      {
        tipo: {
          type: 'string',
          enum: ['login', 'chave'],
          description: 'login (user and password of a site) or key',
        },
        nome: str('for keys, in capitals like GITHUB_TOKEN; for logins, a name like "Stripe dashboard"'),
        site: str('login: site address'),
        motivo: str('why you need it, in one sentence, so the person can decide'),
      },
      ['tipo', 'nome', 'motivo'],
    ),
    risco: () => 'medio',
    titulo: (a) => `Ask for ${a.tipo === 'login' ? 'the login' : 'the key'} "${texto(a.nome)}"`,
    async executa(ctx, a) {
      const it = ctx.db.itemCofrePorNome(ctx.agente.workspaceId, texto(a.nome))
      if (!it) throw new Error('the person did not save anything with that name')
      return it.tipo === 'login'
        ? `Saved in the vault: login "${it.nome}" (user ${it.usuario || 'no user'}). To sign in, click the field and use cofre_digitar.`
        : `Saved in the vault: ${it.nome}. Use it in rodar_comando with segredos: ["${it.nome}"], or cofre_digitar.`
    },
  },
]
