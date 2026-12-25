import { valueMask } from '@broto/types'
import { withTunnelIfNeeded } from '../databaseTunnel'
import { checkQuery, formatLines, readingOnlyQuery } from '../readingDatabase'
import {
  type Context,
  conversation,
  describePage,
  freeMachine,
  inPage,
  obj,
  photo,
  releasedSite,
  seenPage,
  str,
  type Tool,
  text,
  vaultItem,
  vaultValue,
  withPhoto,
} from './common'

export function siteHost(site: string) {
  return site
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/[/?#].*$/, '')
    .replace(/:\d+$/, '')
    .replace(/^\*\./, '')
}

async function checkItemSite(ctx: Context, name: string, site: string) {
  let url = ''
  try {
    url = (await inPage(ctx, { acao: 'ler' })).pagina.url
  } catch {
    throw new Error(`could not check the site of the open page; "${name}" only works on ${site}`)
  }
  if (!releasedSite([site], url))
    throw new Error(`"${name}" only works on ${site}; the open page is a different one`)
}

export const VAULT_ORDER = 11

export const vaultTools: Tool[] = [
  {
    nome: 'cofre_listar',
    grupo: 'cofre',
    nivel: 'ler',
    descricao: 'Lists the vault logins and keys you can use (names only; you never see the values).',
    parametros: obj({}),
    risco: () => 'low',
    titulo: (_, t) => t('titulo.cofre.ver'),
    async executa(ctx) {
      const items = ctx.db
        .vault(ctx.agente.workspaceId)
        .filter((i) => !i.agentes || i.agentes.includes(ctx.agente.id))
        .filter((i) => !i.expiraEm || i.expiraEm > Date.now())
      if (!items.length) return 'The vault is empty for you.'
      return items
        .map((i) =>
          i.tipo === 'login'
            ? `- login "${i.nome}": ${i.site}, user ${i.usuario}`
            : `- key ${i.nome}${i.site ? ` (site ${i.site})` : ''}${i.descricao ? `: ${i.descricao}` : ''} (use it in rodar_comando with segredos: ["${i.nome}"])`,
        )
        .join('\n')
    },
  },
  {
    nome: 'cofre_digitar',
    grupo: 'cofre',
    nivel: 'ler',
    actsOnScreen: true,
    descricao:
      'Puts the user or the password of a vault login (or the value of a key) into a field, without you seeing the value. ' +
      'With campo_da_pagina (the label, the placeholder or a CSS selector, like "Password" or "#password"), it fills in directly in the browser, and only on the page of the item site; a key without a site only goes to rodar_comando. Password and key require campo_da_pagina; only the user can be typed where the cursor is. ' +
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
    risco: () => 'medium',
    titulo: (a, t) =>
      `${t(a.campo === 'usuario' ? 'titulo.cofre.porUsuario' : 'titulo.cofre.porSenha', {
        nome: text(a.nome),
      })}${
        text(a.campo_da_pagina)
          ? ` ${t('titulo.cofre.noCampo', { campo: text(a.campo_da_pagina).slice(0, 30) })}`
          : ''
      }${a.enviar ? ` ${t('titulo.cofre.eEnviar')}` : ''}`,
    async executa(ctx, a) {
      const it = vaultItem(ctx, text(a.nome))
      const site = siteHost(it.site ?? '')
      const target = text(a.campo_da_pagina).trim()
      if (!target && (a.campo !== 'usuario' || it.tipo !== 'login'))
        throw new Error(
          'password and key only go in with campo_da_pagina (the label or selector of the password field); there is no blind typing',
        )
      if (!target) await freeMachine(ctx, { semEsperar: true })
      if (!site)
        throw new Error(
          it.tipo === 'login'
            ? `"${it.nome}" has no site in the vault; ask a person to add the login site`
            : `"${it.nome}" has no site in the vault, so it cannot go into a page; ask a person to add the site to this key in the vault, or use it in rodar_comando with segredos: ["${it.nome}"]`,
        )
      await checkItemSite(ctx, it.nome, site)
      const value = a.campo === 'usuario' && it.tipo === 'login' ? it.usuario : await vaultValue(ctx, it.id)
      const which = a.campo === 'usuario' ? 'the user' : 'the password'
      if (target) {
        const type = a.campo === 'usuario' ? 'usuario' : 'senha'
        const r = await seenPage(ctx, {
          acao: 'preencher',
          alvo: target,
          texto: value,
          enviar: Boolean(a.enviar),
          campo: type,
          site,
        })
        const hide = valueMask([value], 3)
        const response = `Put ${which} of "${it.nome}" in the field "${target}"${a.enviar ? ' and submitted' : ''}.\n\n${hide(describePage(r.pagina, 2000))}`
        return type === 'senha' ? response : withPhoto(ctx, response)
      }
      const m = await freeMachine(ctx, { semEsperar: true })
      await m.central.request(m.id, {
        tipo: 'teclado',
        agente: ctx.agente.id,
        ...conversation(ctx),
        texto: value,
      })
      return photo(ctx, `Typed ${which} of "${it.nome}".`)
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
    risco: () => 'low',
    titulo: (a, t) =>
      t('titulo.cofre.consultar', {
        nome: text(a.nome),
        sql: text(a.sql).replace(/\s+/g, ' ').slice(0, 120),
      }),
    deFora: (a) => `database ${text(a.nome)}`,
    async executa(ctx, a) {
      const checked = checkQuery(text(a.sql))
      if (!checked.ok) throw new Error(checked.motivo)
      const it = vaultItem(ctx, text(a.nome))
      if (it.tipo !== 'chave')
        throw new Error(`"${it.nome}" is a site login; the database address goes in the vault as a key`)
      const r = await withTunnelIfNeeded(
        await vaultValue(ctx, it.id),
        (name) => vaultValue(ctx, vaultItem(ctx, name).id),
        (address) => readingOnlyQuery(address, text(a.sql), ctx.sinal ? { sinal: ctx.sinal } : {}),
      )
      return formatLines(r.linhas, r.cortadas)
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
        site: str('site address: of the login, or of the page where the key is filled in'),
        motivo: str('why you need it, in one sentence, so the person can decide'),
      },
      ['tipo', 'nome', 'motivo'],
    ),
    risco: () => 'medium',
    titulo: (a, t) =>
      t(a.tipo === 'login' ? 'titulo.cofre.pedirLogin' : 'titulo.cofre.pedirChave', { nome: text(a.nome) }),
    async executa(ctx, a) {
      const it = ctx.db.vaultItemByName(ctx.agente.workspaceId, text(a.nome))
      if (!it) throw new Error('the person did not save anything with that name')
      return it.tipo === 'login'
        ? `Saved in the vault: login "${it.nome}" (user ${it.usuario || 'no user'}). To sign in, click the field and use cofre_digitar.`
        : `Saved in the vault: ${it.nome}. Use it in rodar_comando with segredos: ["${it.nome}"], or cofre_digitar.`
    },
  },
]
