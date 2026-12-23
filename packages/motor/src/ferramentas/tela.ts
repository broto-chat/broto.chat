import { conferirDestino, resolverDoSistema } from '../destinoSeguro'
import {
  comFoto,
  confereSite,
  conv,
  descrevePagina,
  type Ferramenta,
  foto,
  maquinaLivre,
  naPagina,
  obj,
  rede,
  str,
  texto,
} from './comum'

const num = (descricao: string) => ({ type: 'number', description: descricao })

export const ORDEM = 10

export const ferramentas: Ferramenta[] = [
  {
    nome: 'tela_ver',
    grupo: 'computador',
    nivel: 'ler',
    descricao:
      'Takes a picture of your computer screen (1280×800). Use it before clicking, to know where things are.',
    parametros: obj({}),
    risco: () => 'baixo',
    titulo: () => 'Look at the screen',
    executa: (ctx) => foto(ctx, 'This is your screen now.'),
  },
  {
    nome: 'tela_clicar',
    grupo: 'computador',
    nivel: 'escrever',
    descricao:
      'Clicks a point on the screen (in pixels, from the top-left corner) and returns the screen afterwards.',
    parametros: obj(
      {
        x: num('horizontal position, from 0 to 1279'),
        y: num('vertical position, from 0 to 799'),
        botao: { type: 'string', enum: ['esquerdo', 'direito'], description: 'default: esquerdo' },
        duplo: { type: 'boolean', description: 'double click' },
      },
      ['x', 'y'],
    ),
    risco: () => 'baixo',
    titulo: (a) => `Click at ${Math.round(Number(a.x))}, ${Math.round(Number(a.y))}`,
    async executa(ctx, a) {
      const m = await maquinaLivre(ctx)
      const acao = a.duplo ? 'duplo' : a.botao === 'direito' ? 'direito' : 'clicar'
      await m.central.pede(m.id, {
        tipo: 'mouse',
        agente: ctx.agente.id,
        ...conv(ctx),
        acao,
        x: Number(a.x),
        y: Number(a.y),
      })
      return foto(ctx, 'Clicked.')
    },
  },
  {
    nome: 'tela_digitar',
    grupo: 'computador',
    nivel: 'escrever',
    descricao: 'Types text where the cursor is. For passwords and keys, use cofre_digitar.',
    parametros: obj({ texto: str('the text') }, ['texto']),
    risco: () => 'baixo',
    titulo: (a) => `Type "${texto(a.texto).slice(0, 40)}"`,
    async executa(ctx, a) {
      const m = await maquinaLivre(ctx)
      await m.central.pede(m.id, {
        tipo: 'teclado',
        agente: ctx.agente.id,
        ...conv(ctx),
        texto: texto(a.texto),
      })
      return foto(ctx, 'Typed.')
    },
  },
  {
    nome: 'tela_tecla',
    grupo: 'computador',
    nivel: 'escrever',
    descricao:
      'Presses keys or shortcuts, separated by spaces, in xdotool format: Return, Tab, Escape, BackSpace, ctrl+l, ctrl+a, alt+F4.',
    parametros: obj({ teclas: str('the keys, like "ctrl+l" or "Return"') }, ['teclas']),
    risco: () => 'baixo',
    titulo: (a) => `Press ${texto(a.teclas)}`,
    async executa(ctx, a) {
      const m = await maquinaLivre(ctx)
      await m.central.pede(m.id, {
        tipo: 'teclado',
        agente: ctx.agente.id,
        ...conv(ctx),
        teclas: texto(a.teclas),
      })
      return foto(ctx, 'Pressed.')
    },
  },
  {
    nome: 'tela_rolar',
    grupo: 'computador',
    nivel: 'escrever',
    descricao: 'Scrolls the screen (or whatever is under the point x, y) up or down.',
    parametros: obj(
      {
        direcao: { type: 'string', enum: ['cima', 'baixo'] },
        quantidade: num('how much to scroll, from 1 to 30 (default 5)'),
        x: num('optional: where to scroll'),
        y: num('optional: where to scroll'),
      },
      ['direcao'],
    ),
    risco: () => 'baixo',
    titulo: (a) => `Scroll ${texto(a.direcao, 'baixo')}`,
    async executa(ctx, a) {
      const m = await maquinaLivre(ctx)
      await m.central.pede(m.id, {
        tipo: 'mouse',
        agente: ctx.agente.id,
        ...conv(ctx),
        acao: 'rolar',
        direcao: a.direcao === 'cima' ? 'cima' : 'baixo',
        quantidade: Number(a.quantidade ?? 5),
        ...(a.x !== undefined && a.y !== undefined ? { x: Number(a.x), y: Number(a.y) } : {}),
      })
      return foto(ctx, 'Scrolled.')
    },
  },
  {
    nome: 'navegador_abrir',
    grupo: 'computador',
    nivel: 'escrever',
    descricao:
      'Opens an address in your browser (on your screen, with the logins you already made in it) and returns the screen. Use it for sites that need a login or clicks; to just read a public page, abrir_pagina is faster.',
    parametros: obj({ url: str('full address, with https://') }, ['url']),
    risco: () => 'baixo',
    titulo: (a) =>
      `Open ${texto(a.url)
        .replace(/^https?:\/\//, '')
        .slice(0, 60)} in the browser`,
    async executa(ctx, a) {
      const m = await maquinaLivre(ctx)
      const url = texto(a.url)
      if (!/^https?:\/\//.test(url)) throw new Error('the address must start with http:// or https://')
      confereSite(ctx.agente, url)
      const o = rede(ctx)
      const d = await conferirDestino(url, o.resolver ?? resolverDoSistema, o.excecoes, o.proibidos)
      if (!d.ok) throw new Error(d.motivo)
      await m.central.pede(m.id, { tipo: 'navegador', agente: ctx.agente.id, ...conv(ctx), url }, 60_000)
      return foto(ctx, `Opened ${url}.`)
    },
  },
  {
    nome: 'navegador_ler',
    grupo: 'computador',
    nivel: 'ler',
    descricao:
      'Reads the page open in your browser from the inside: address, title, text, links and fields (with the names that work for navegador_clicar and navegador_preencher). More precise than the picture for reading.',
    parametros: obj({}),
    risco: () => 'baixo',
    titulo: () => 'Read the open page',
    deFora: () => 'page open in the browser',
    async executa(ctx) {
      const r = await naPagina(ctx, { acao: 'ler' })
      return descrevePagina(r.pagina, 12_000)
    },
  },
  {
    nome: 'navegador_clicar',
    grupo: 'computador',
    nivel: 'escrever',
    descricao:
      'Clicks a link or button on the open page by its text ("Sign in", "Next page") or by a CSS selector. Returns the screen and the page text afterwards.',
    parametros: obj({ alvo: str('the button or link text, or a CSS selector') }, ['alvo']),
    risco: () => 'baixo',
    titulo: (a) => `Click "${texto(a.alvo).slice(0, 40)}"`,
    deFora: () => 'page open in the browser',
    async executa(ctx, a) {
      const r = await naPagina(ctx, { acao: 'clicar', alvo: texto(a.alvo) })
      return comFoto(ctx, `${r.feito}\n\n${descrevePagina(r.pagina, 3000)}`)
    },
  },
  {
    nome: 'navegador_preencher',
    grupo: 'computador',
    nivel: 'escrever',
    descricao:
      'Fills in a field on the open page, found by label, placeholder, name or CSS selector. With enviar, submits the form. Never use it for passwords: there is cofre_digitar for that.',
    parametros: obj(
      {
        alvo: str('label, placeholder, field name or CSS selector'),
        texto: str('what to write'),
        enviar: { type: 'boolean', description: 'submit the form afterwards' },
      },
      ['alvo', 'texto'],
    ),
    risco: () => 'baixo',
    titulo: (a) => `Fill in "${texto(a.alvo).slice(0, 30)}"${a.enviar ? ' and submit' : ''}`,
    deFora: () => 'page open in the browser',
    async executa(ctx, a) {
      const r = await naPagina(ctx, {
        acao: 'preencher',
        alvo: texto(a.alvo),
        texto: texto(a.texto),
        enviar: Boolean(a.enviar),
      })
      return comFoto(ctx, `${r.feito}\n\n${descrevePagina(r.pagina, 3000)}`)
    },
  },
]
