import { checkDestination, resolveFromSystem } from '../safeDestination'
import {
  checkSite,
  conversation,
  describePage,
  freeMachine,
  inPage,
  machineNetwork,
  network,
  obj,
  photo,
  seenPage,
  str,
  type Tool,
  text,
  withPhoto,
} from './common'

const num = (description: string) => ({ type: 'number', description: description })

export const SCREEN_ORDER = 10

export const screenTools: Tool[] = [
  {
    nome: 'tela_ver',
    grupo: 'computador',
    nivel: 'ler',
    descricao:
      'Takes a picture of your computer screen (1280×800). Use it before clicking, to know where things are.',
    parametros: obj({}),
    risco: () => 'low',
    titulo: (_, t) => t('titulo.tela.olhar'),
    executa: (ctx) => photo(ctx, 'This is your screen now.'),
  },
  {
    nome: 'tela_clicar',
    grupo: 'computador',
    nivel: 'escrever',
    actsOnScreen: true,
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
    risco: () => 'low',
    titulo: (a, t) => t('titulo.tela.clicarEm', { x: Math.round(Number(a.x)), y: Math.round(Number(a.y)) }),
    async executa(ctx, a) {
      const m = await freeMachine(ctx)
      const action = a.duplo ? 'duplo' : a.botao === 'direito' ? 'direito' : 'clicar'
      await m.central.request(m.id, {
        tipo: 'mouse',
        agente: ctx.agente.id,
        ...conversation(ctx),
        acao: action,
        x: Number(a.x),
        y: Number(a.y),
      })
      return photo(ctx, 'Clicked.')
    },
  },
  {
    nome: 'tela_digitar',
    grupo: 'computador',
    nivel: 'escrever',
    actsOnScreen: true,
    descricao: 'Types text where the cursor is. For passwords and keys, use cofre_digitar.',
    parametros: obj({ texto: str('the text') }, ['texto']),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.tela.digitar', { texto: text(a.texto).slice(0, 40) }),
    async executa(ctx, a) {
      const m = await freeMachine(ctx)
      await m.central.request(m.id, {
        tipo: 'teclado',
        agente: ctx.agente.id,
        ...conversation(ctx),
        texto: text(a.texto),
      })
      return photo(ctx, 'Typed.')
    },
  },
  {
    nome: 'tela_tecla',
    grupo: 'computador',
    nivel: 'escrever',
    actsOnScreen: true,
    descricao:
      'Presses keys or shortcuts, separated by spaces, in xdotool format: Return, Tab, Escape, BackSpace, ctrl+l, ctrl+a, alt+F4.',
    parametros: obj({ teclas: str('the keys, like "ctrl+l" or "Return"') }, ['teclas']),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.tela.apertar', { teclas: text(a.teclas) }),
    async executa(ctx, a) {
      const m = await freeMachine(ctx)
      await m.central.request(m.id, {
        tipo: 'teclado',
        agente: ctx.agente.id,
        ...conversation(ctx),
        teclas: text(a.teclas),
      })
      return photo(ctx, 'Pressed.')
    },
  },
  {
    nome: 'tela_rolar',
    grupo: 'computador',
    nivel: 'escrever',
    actsOnScreen: true,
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
    risco: () => 'low',
    titulo: (a, t) => t(a.direcao === 'cima' ? 'titulo.tela.rolarCima' : 'titulo.tela.rolarBaixo'),
    async executa(ctx, a) {
      const m = await freeMachine(ctx)
      await m.central.request(m.id, {
        tipo: 'mouse',
        agente: ctx.agente.id,
        ...conversation(ctx),
        acao: 'rolar',
        direcao: a.direcao === 'cima' ? 'cima' : 'baixo',
        quantidade: Number(a.quantidade ?? 5),
        ...(a.x !== undefined && a.y !== undefined ? { x: Number(a.x), y: Number(a.y) } : {}),
      })
      return photo(ctx, 'Scrolled.')
    },
  },
  {
    nome: 'navegador_abrir',
    grupo: 'computador',
    nivel: 'escrever',
    actsOnScreen: true,
    descricao:
      'Opens an address in your browser (on your screen, with the logins you already made in it) and returns the screen. Use it for sites that need a login or clicks; to just read a public page, abrir_pagina is faster.',
    parametros: obj({ url: str('full address, with https://') }, ['url']),
    risco: () => 'low',
    titulo: (a, t) =>
      t('titulo.tela.abrir', {
        url: text(a.url)
          .replace(/^https?:\/\//, '')
          .slice(0, 60),
      }),
    async executa(ctx, a) {
      const m = await freeMachine(ctx)
      const url = text(a.url)
      if (!/^https?:\/\//.test(url)) throw new Error('the address must start with http:// or https://')
      checkSite(ctx.agente, url)
      const o = network(ctx)
      const d = await checkDestination(url, o.resolver ?? resolveFromSystem, o.excecoes, o.proibidos)
      if (!d.ok) throw new Error(d.motivo)
      await m.central.request(
        m.id,
        {
          tipo: 'navegador',
          agente: ctx.agente.id,
          ...conversation(ctx),
          url,
          network: machineNetwork(ctx),
        },
        60_000,
      )
      return photo(ctx, `Opened ${url}.`)
    },
  },
  {
    nome: 'navegador_ler',
    grupo: 'computador',
    nivel: 'ler',
    descricao:
      'Reads the page open in your browser from the inside: address, title, text, links and fields (with the names that work for navegador_clicar and navegador_preencher). More precise than the picture for reading.',
    parametros: obj({}),
    risco: () => 'low',
    titulo: (_, t) => t('titulo.tela.lerPagina'),
    deFora: () => 'page open in the browser',
    async executa(ctx) {
      const r = await seenPage(ctx, { acao: 'ler' })
      return describePage(r.pagina, 12_000)
    },
  },
  {
    nome: 'navegador_clicar',
    grupo: 'computador',
    nivel: 'escrever',
    actsOnScreen: true,
    descricao:
      'Clicks a link or button on the open page by its text ("Sign in", "Next page") or by a CSS selector. Returns the screen and the page text afterwards.',
    parametros: obj({ alvo: str('the button or link text, or a CSS selector') }, ['alvo']),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.tela.clicar', { alvo: text(a.alvo).slice(0, 40) }),
    deFora: () => 'page open in the browser',
    async executa(ctx, a) {
      const r = await seenPage(ctx, { acao: 'clicar', alvo: text(a.alvo) })
      return withPhoto(ctx, `${r.feito}\n\n${describePage(r.pagina, 3000)}`)
    },
  },
  {
    nome: 'navegador_preencher',
    grupo: 'computador',
    nivel: 'escrever',
    actsOnScreen: true,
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
    risco: () => 'low',
    titulo: (a, t) =>
      t(a.enviar ? 'titulo.tela.preencherEnviar' : 'titulo.tela.preencher', {
        alvo: text(a.alvo).slice(0, 30),
      }),
    deFora: () => 'page open in the browser',
    async executa(ctx, a) {
      const r = await seenPage(ctx, {
        acao: 'preencher',
        alvo: text(a.alvo),
        texto: text(a.texto),
        enviar: Boolean(a.enviar),
      })
      return withPhoto(ctx, `${r.feito}\n\n${describePage(r.pagina, 3000)}`)
    },
  },
]
