import {
  type Agent,
  cost,
  costForLimit,
  effectiveAccess,
  type Id,
  limitOf,
  type Machine,
  monthStart,
  type Part,
  readableSize,
  receivedDeliveryPath,
  receivedPath,
  suggestNames,
  type Workspace,
  type WorkspaceLanguage,
} from '@broto/tipos'
import { appOficial } from '../apps'
import { tradutorNucleo } from '../catalogos/nucleo'
import { provedorComContas } from '../contas'
import { REGRA_ENVELOPE } from '../conteudoDeFora'
import type { OpcoesRede } from '../destinoSeguro'
import { ErroDeConta } from '../erroDeConta'
import type { Provedor } from '../historico'
import type { LinhaConversa } from '../memoria'
import { memoriasQueCombinam } from '../memoriaQueCombina'
import { anthropic } from '../provedores/anthropic'
import { provedorDoCli, textoDoCli } from '../provedores/clis'
import { demo } from '../provedores/demo'
import { openai } from '../provedores/openai'
import { regrasDoTime } from '../regrasDoTime'
import { MotorBase } from './base'
import { agora } from './comum'

const COMO_ESCREVER = [
  'How to write: short, direct sentences, like a coworker. No em dash (—): use a period or a comma. No bold on every line, no lists for a single item.',
  'When the person has already decided, do it. Do not repeat the plan you already showed or ask for the same confirmation again.',
  'Ask only what blocks you and has no reasonable default: at most one question per message.',
  'If a tool or permission is missing, say exactly which one and what the person can do. Never invent a menu or a setting you have not seen.',
  "Do not look at the person's folders outside your own unless they ask, and do not mention projects you saw in passing.",
].join('\n')

const IDIOMA_RESPOSTA: Record<WorkspaceLanguage, string> = {
  'pt-BR': 'Responda em português do Brasil.',
  en: 'Answer in English.',
  es: 'Responde en español.',
}

const aptDo = (programas: string[]) =>
  programas.includes('sudo apt')
    ? ' and system packages with sudo apt-get install -y'
    : programas.includes('apt (root)')
      ? ' and system packages with apt-get install -y'
      : ''

export function comoEOComputador(m: Pick<Machine, 'tipo' | 'sistema'> | null) {
  const so = m?.sistema?.so ?? ''
  if (m?.sistema?.tela === false)
    return m.sistema.navegador
      ? 'Your computer has no desktop, but it has a browser: it runs windowless, only yours, with your profile. navegador_abrir opens the page; navegador_ler, navegador_clicar and navegador_preencher act inside it; tela_ver shows the open page, and mouse and keyboard act inside it. Programs with a window do not open here, and pedir_ajuda_na_tela is no use, because there is no screen for the person to take over: ask for what only they can do in the conversation. Never say you have no screen or browser without first trying navegador_abrir.'
      : 'Your computer has no desktop and no browser: read pages with abrir_pagina and work through commands. If the work needs a browser, ask whoever looks after the machine to install Google Chrome or Chromium on it.'
  if (!so || /^linux/i.test(so))
    return 'You have a computer of your own, with a 1280×800 screen and a Linux desktop: a top bar with the applications menu and the open windows, a dock at the bottom with browser, files and terminal. A program with a window that you start with rodar_comando opens on this screen.'
  const nome = /^darwin/i.test(so) ? 'macOS' : /^win/i.test(so) ? 'Windows' : 'its system'
  return `You use a real computer (${nome}): tela_ver shows its screen, and mouse and keyboard act on the open apps of whoever lent it, so check before clicking and do not close what you did not open. navegador_abrir opens a browser only yours, with your profile, next to the person's apps.`
}

export function oQueAMaquinaTem(m: Pick<Machine, 'tipo' | 'sistema'> | null) {
  const sis = m?.sistema
  if (!sis) return ''
  const programas = (sis.programas ?? [])
    .filter((p) => typeof p === 'string' && /^[\w.+ ()-]{1,30}$/.test(p))
    .slice(0, 20)
  const so = /^linux/i.test(sis.so)
    ? 'Linux'
    : /^darwin/i.test(sis.so)
      ? 'macOS'
      : /^win/i.test(sis.so)
        ? 'Windows'
        : sis.so.slice(0, 30)
  const partes = [
    `Your computer runs ${so}${programas.length ? ` and already has ${programas.join(', ')}` : ''}.`,
    m.tipo === 'connected'
      ? "It is a person's computer: install only what the work needs, inside your folder, and ask before touching the system."
      : 'You can install whatever the work needs: project dependencies (npm, pnpm, yarn, bun, pip in a venv: python3 -m venv .venv), ' +
        `global tools with npm i -g (they stay in your folder)${aptDo(programas)}. ` +
        'Clone and run projects in your folder, without asking permission for that. A program the whole team uses (bun, gh): look first in compartilhada/.ferramentas/bin, which is on the PATH, and if it is missing, install it there once.',
    'Long-running dev servers, builds or tests: use processo_iniciar and carry on with the conversation; you are notified when it finishes.',
  ]
  return partes.join(' ')
}

const PROGRAMAS_DO_SERVIDOR = ['git', 'gh', 'node', 'npm', 'bun', 'python3', 'curl', 'tar']

let programasDoServidor: { lista: string[]; em: number } | null = null

export function oQueOServidorTem(tem: (programa: string) => boolean = (p) => Boolean(Bun.which(p))) {
  if (!programasDoServidor || Date.now() - programasDoServidor.em > 10 * 60_000)
    programasDoServidor = { lista: PROGRAMAS_DO_SERVIDOR.filter(tem), em: Date.now() }
  const ja = programasDoServidor.lista
  const falta = PROGRAMAS_DO_SERVIDOR.filter((p) => !ja.includes(p))
  return [
    `Your commands run on the broto server, in your folder${ja.length ? `, and it already has ${ja.join(', ')}` : ''}.${falta.length ? ` It does not have ${falta.join(', ')}.` : ''}`,
    'Missing a program? Install it without asking permission, in your folder: npm i -g <package> lands in .ferramentas/, and a binary downloaded from the official site goes in .ferramentas/bin (gh comes from github.com/cli/cli/releases, linux_amd64 or linux_arm64 according to uname -m); both folders are already on the PATH. A program the whole team uses (bun, gh): look first in compartilhada/.ferramentas/bin, which is also on the PATH, and if it is missing, install it there once, so nobody installs it again. Project dependencies with npm, pnpm, yarn or bun, and Python in a venv (python3 -m venv .venv). Clone and run projects in your folder.',
    'Long-running dev servers, builds or tests: use processo_iniciar and carry on with the conversation; you are notified when it finishes.',
  ].join(' ')
}

export abstract class MotorContexto extends MotorBase {
  provedor(agente: Agent, aoUsarConta?: (contaId: Id) => void): Provedor {
    if (this.o.provedorDe) return this.o.provedorDe(agente)
    const ws = agente.workspaceId
    switch (agente.provedor) {
      case 'demo':
        return demo(this.idiomaDe(agente))
      case 'anthropic': {
        const antiga = () => {
          const k = this.o.chave(ws, 'ANTHROPIC_API_KEY')
          if (!k) throw new ErroDeConta('sem_conta', 'Anthropic', 'no ANTHROPIC_API_KEY')
          return anthropic(k)
        }
        if (!this.o.contas) return antiga()
        return provedorComContas(agente, this.o.contas, (c) => anthropic(c.chave), antiga, aoUsarConta)
      }
      case 'openai': {
        const doCofre = this.o.chave(ws, 'OPENAI_BASE_URL')
        const base = doCofre ?? this.o.openaiBase ?? 'https://api.openai.com/v1'
        const doCofreReal = doCofre !== undefined && doCofre !== this.o.openaiBase ? doCofre : undefined
        const redeAntiga: OpcoesRede | undefined = doCofreReal
          ? (this.o.redeContasIa?.(doCofreReal) ?? { excecoes: [] })
          : undefined
        const antiga = () => {
          const k = this.o.chave(ws, 'OPENAI_API_KEY')
          if (!k && ehDaOpenAi(base)) throw new ErroDeConta('sem_conta', 'OpenAI', 'no OPENAI_API_KEY')
          return openai(base, k, redeAntiga ? { rede: redeAntiga } : {})
        }
        if (!this.o.contas) return antiga()
        return provedorComContas(
          agente,
          this.o.contas,
          (c) =>
            c.enderecoBase && this.o.redeContasIa
              ? openai(c.enderecoBase, c.chave, { rede: this.o.redeContasIa(c.enderecoBase) })
              : openai(c.enderecoBase ?? base, c.chave),
          antiga,
          aoUsarConta,
        )
      }
      case 'ollama':
        return openai(`${this.o.chave(ws, 'OLLAMA_URL') ?? this.o.ollamaUrl}/v1`, undefined, {
          local: true,
          idioma: this.idiomaDaVez(null, agente),
        })
      case 'claude-code':
      case 'codex':
        return provedorDoCli(agente.provedor, agente, this.o, aoUsarConta)
    }
  }

  protected idiomaDe(agente: Agent) {
    return agente.responsavelId ? this.db.pessoa(agente.responsavelId)?.idioma : undefined
  }

  protected idiomaDaVez(pessoaId: Id | null | undefined, agente?: Agent | null): WorkspaceLanguage {
    return (
      (pessoaId ? this.db.pessoa(pessoaId)?.idioma : undefined) ??
      (agente ? this.idiomaDe(agente) : undefined) ??
      'en'
    )
  }

  gastoDoMes(ws: Workspace, agenteId?: Id) {
    const inicio = new Date()
    inicio.setDate(1)
    inicio.setHours(0, 0, 0, 0)
    let total = 0
    for (const u of this.db.uso(ws.id, inicio.getTime())) {
      if (agenteId && u.agenteId !== agenteId) continue
      const a = this.db.agente(u.agenteId)
      if (!a) continue
      total += cost(a.provedor, a.modelo, u.entrada, u.saida, ws.ajustes.precos) ?? 0
    }
    return total
  }

  gastoDaPessoa(ws: Workspace, pessoaId: Id) {
    let total = 0
    const cache = new Map<Id, Agent | null>()
    for (const e of this.db.execucoesDesde(ws.id, monthStart())) {
      if (!cache.has(e.agenteId)) cache.set(e.agenteId, this.db.agente(e.agenteId))
      const a = cache.get(e.agenteId)
      if ((e.pessoaId ?? a?.responsavelId) !== pessoaId || !a) continue
      total += costForLimit(a.provedor, a.modelo, e.tokensEntrada, e.tokensSaida, ws.ajustes.precos)
    }
    return total
  }

  usoPorAgente(ws: Workspace) {
    const linhas = new Map<Id, { gasto: number; execucoes: number }>()
    const cache = new Map<Id, Agent | null>()
    for (const e of this.db.execucoesDesde(ws.id, monthStart())) {
      if (!cache.has(e.agenteId)) cache.set(e.agenteId, this.db.agente(e.agenteId))
      const a = cache.get(e.agenteId)
      if (!a) continue
      const l = linhas.get(a.id) ?? { gasto: 0, execucoes: 0 }
      l.gasto += cost(a.provedor, a.modelo, e.tokensEntrada, e.tokensSaida, ws.ajustes.precos) ?? 0
      if (e.estado !== 'queued' && e.estado !== 'running') l.execucoes++
      linhas.set(a.id, l)
    }
    return this.db.agentes(ws.id).map((a) => ({
      agenteId: a.id,
      nome: a.nome,
      gasto: linhas.get(a.id)?.gasto ?? 0,
      execucoes: linhas.get(a.id)?.execucoes ?? 0,
      limiteMensal: a.limiteMensal,
      limiteExecucoes: a.limiteExecucoes,
    }))
  }

  protected bloqueioDeExecucoes(agente: Agent, ws: Workspace, idioma?: WorkspaceLanguage): string | null {
    const lim = agente.limiteExecucoes
    if (lim === null) return null
    const { t } = tradutorNucleo(idioma)
    const feitas = this.usoPorAgente(ws).find((u) => u.agenteId === agente.id)?.execucoes ?? 0
    const mes = new Date().toISOString().slice(0, 7)
    const avisaUma = (nivel: string, resumo: string) => {
      const k = `${ws.id}:agente-exec:${agente.id}:${mes}:${nivel}`
      if (this.avisosDeLimite.has(k)) return
      this.avisosDeLimite.add(k)
      this.db.registra({
        workspaceId: ws.id,
        tipo: 'limite.agente',
        atorTipo: 'system',
        atorId: null,
        resumo,
        dados: { agenteId: agente.id, medida: 'execucoes', uso: feitas, limite: lim, nivel },
      })
    }
    if (feitas >= lim) {
      avisaUma('100', t('limite.agenteExecucoes.parou', { nome: agente.nome, lim }))
      return t('limite.agenteExecucoes.bloqueio', { nome: agente.nome, lim })
    }
    if (feitas >= lim * 0.8)
      avisaUma('80', t('limite.agenteExecucoes.aviso', { nome: agente.nome, feitas, lim }))
    return null
  }

  bloqueio(agente: Agent, ws: Workspace, pessoaId: Id | null = null): string | null {
    const idioma = this.idiomaDaVez(pessoaId, agente)
    const { t } = tradutorNucleo(idioma)
    if (agente.pausado) return t('limite.pausado', { nome: agente.nome })
    const naoPode = this.bloqueioDeExecucoes(agente, ws, idioma)
    if (naoPode) return naoPode
    if (agente.limiteMensal !== null && this.gastoDoMes(ws, agente.id) >= agente.limiteMensal)
      return t('limite.agenteMensal', { nome: agente.nome, valor: agente.limiteMensal.toFixed(2) })
    if (ws.ajustes.tetoMensal !== null && this.gastoDoMes(ws) >= ws.ajustes.tetoMensal)
      return t('limite.teto', { valor: ws.ajustes.tetoMensal.toFixed(2) })
    const m = pessoaId ? this.db.membro(ws.id, pessoaId) : null
    if (m) {
      const lim = limitOf(m, ws.ajustes.limites).valor
      if (lim !== null) {
        const gasto = this.gastoDaPessoa(ws, m.id)
        const mes = new Date().toISOString().slice(0, 7)
        const avisaUma = (nivel: string, resumo: string) => {
          const k = `${ws.id}:${m.id}:${mes}:${nivel}`
          if (this.avisosDeLimite.has(k)) return
          this.avisosDeLimite.add(k)
          this.db.registra({
            workspaceId: ws.id,
            tipo: 'limite.pessoa',
            atorTipo: 'system',
            atorId: null,
            resumo,
            dados: { pessoaId: m.id, gasto, limite: lim, nivel },
          })
          this.avisa(ws.id, { tipo: 'membros' })
        }
        if (gasto >= lim) {
          avisaUma('100', t('limite.pessoa.chegou', { nome: m.nome, valor: lim.toFixed(2) }))
          if (ws.ajustes.limites.noLimite === 'parar')
            return t('limite.pessoa.bloqueio', { nome: m.nome, valor: lim.toFixed(2) })
        } else if (ws.ajustes.limites.aviso80 && gasto >= lim * 0.8)
          avisaUma('80', t('limite.pessoa.aviso80', { nome: m.nome, valor: lim.toFixed(2) }))
      }
    }
    return null
  }

  protected nomeDo(tipo: string, id: Id | null) {
    if (!id) return 'System'
    return (tipo === 'agent' ? this.db.agente(id)?.nome : this.db.pessoa(id)?.nome) ?? '?'
  }

  protected sistema(agente: Agent, ws: Workspace) {
    const linguagem =
      ws.ajustes.linguagem === 'simples'
        ? 'Speak plainly, without technical jargon, as if to someone who does not program.'
        : 'You may use technical terms, commands and file paths.'
    const outros = this.db
      .agentes(ws.id)
      .filter((a) => a.id !== agente.id)
      .map((a) => `${a.nome} (${a.funcao || 'no role'})`)
      .join(', ')
    return [
      `You are ${agente.nome}, ${agente.funcao || 'an agent'} of the team "${ws.nome}" on broto.chat.`,
      `${IDIOMA_RESPOSTA[this.idiomaDe(agente) ?? 'en']} Start with the result, in 2 or 3 short sentences; details only if asked.`,
      linguagem,
      COMO_ESCREVER,
      textoDoCli(agente, Boolean(agente.maquinaId)),
      agente.maquinaId
        ? `${comoEOComputador(this.db.maquina(agente.maquinaId))} For sites that ask for a login or clicks, open them in the browser (navegador_abrir); read the page from the inside (navegador_ler) and click or fill by name (navegador_clicar, navegador_preencher); when that is not enough, look at the screen (tela_ver) and use mouse and keyboard. Commands run on it. Passwords and keys come from the vault (cofre_listar; cofre_digitar types the user or password straight into the page field with campo_da_pagina; rodar_comando with secrets); if one is missing, ask for it with cofre_pedir, never in the conversation. When only a person can do something on the screen (sign in to an account, a code from their phone, a robot check), leave the right page open and use pedir_ajuda_na_tela: they take over, do it and hand back, and you carry on from where they stopped. A page that arrives empty or with only the title usually builds its content in the browser: open it with navegador_abrir instead of abrir_pagina. What the browser downloads (spreadsheet, PDF, report) you see with navegador_baixados and hand over in the conversation with entregar_baixado; never say you cannot bring a download without trying.`
        : 'You have a computer of your own: a work folder where you can read and write files.',
      agente.maquinaId
        ? oQueAMaquinaTem(this.db.maquina(agente.maquinaId))
        : agente.acessos.comandos === 'escrever'
          ? oQueOServidorTem()
          : '',
      this.semTerminal(agente),
      `In your folder, compartilhada/ is the same for all agents ${agente.maquinaId ? 'of this computer' : 'of the team'}: look there before cloning a repository or downloading something large, and put there what the others will use (repositories, data, tools). Never put passwords, keys, .env or logins there.`,
      agente.acessos.tarefas === 'escrever'
        ? 'Work of more than a few steps (investigating, building or fixing a project, reviewing a lot of things): use trabalhar_em_segundo_plano, say in one line what you will do and end your turn; the report arrives in the conversation when it is done.'
        : '',
      agente.acessos.comandos === 'escrever'
        ? 'Before long work (a board task, background work or a request with several steps), start by restating the goal in your own words, in one sentence. To change code in a repository, prepare your own copy with preparar_copia (a branch and a folder only yours) and remove it with remover_copia after the PR. In a repository with broto.json (the project contract): run verificar_projeto before saying you are done and before opening a PR; the PR only goes out with the contract passing, and you fix the cause instead of working around it. At levels 2 and 3, the PR only merges with the verdict of another agent: whoever did not write the code prepares a copy of the PR branch and runs verificar_pr (the gates again, the behavior proven and the diff checked without trusting the description). If you are asked to verify, do not touch the code and give the verdict with the reason. A correction the person makes that holds forever becomes a rule in broto.json (pattern, files and how to fix), not a memory note. You get an ADR number with reservar_adr, never by guessing. A test that also fails on main is not yours: before investigating a failure, read compartilhada/falhas-conhecidas.md; if it is not there, check once on main and write down the test, the reason and the date. Do not create markdown, comments or notes nobody asked for. Refer to each screen by the name in the function map, if the project has one.'
        : '',
      this.incidenteDoTime(agente, ws),
      agente.acessos.tarefas === 'escrever'
        ? "A task that arrived on its own (imported, or coming back to you): before starting, check in #tarefas whether the PM's latest triage gave this work to another colleague or changed the order. If so, stop and say so in one line, instead of doing it in parallel."
        : '',
      agente.acessos.tarefas === 'ler' || agente.acessos.tarefas === 'escrever'
        ? `You read the task board with ver_quadro (the list, with owner and state) and ler_tarefa (one by number). Before stating who handles what or that something has an owner, check the board; say what you did not check.${agente.acessos.tarefas === 'escrever' ? ' To change state, owner or priority, or to archive a duplicate task, use mover_tarefa with the reason, instead of asking a person.' : ''}`
        : '',
      'In a channel, @Name in your reply calls the colleague: they read and answer right there. To keep the work moving, finish by calling whoever does the next step (the dev, the QA, the PM). If you say you will come back later, schedule it with agendar_retorno; if you do not, broto schedules it for you.',
      'When you produce a document, write the file and use the entregar tool.',
      "Risky actions (running commands, sending data) may ask for a person's OK; that is normal, just carry on.",
      REGRA_ENVELOPE,
      outros ? `Colleagues you can call: ${outros}.` : '',
      regrasDoTime(this.db.paginas(agente.workspaceId), agente.setorId),
      agente.instrucoes ? `\nInstructions from whoever looks after you:\n${agente.instrucoes}` : '',
      this.memoriaDe(agente),
      this.habilidadesDe(agente),
      this.cerebroDe(agente),
      ws.ajustes.principalId === agente.id
        ? '\nYou are the main agent of the team: when asked "what is new", summarize what the colleagues did (it comes in the request), starting with what needs the person.'
        : '',
      this.gestaoDe(agente, ws),
      this.githubDoTime(ws),
    ]
      .filter(Boolean)
      .join('\n')
  }

  protected githubDoTime(ws: Workspace) {
    const ligado = this.db
      .conexoes(ws.id)
      .some(
        (c) =>
          c.estado === 'connected' &&
          (c.app === 'github' || c.autenticacao === 'github-app') &&
          appOficial(c),
      )
    return ligado
      ? 'The GitHub connected to the team also works in the terminal: whoever writes in the GitHub app and runs commands clones, commits, pushes and opens PRs with git and gh, including in a private repository, without a key in the vault. Never ask for a GitHub key for that. ' +
          'To read code, PRs, diffs, checks or the log of an Action, use git and gh through rodar_comando (git clone, gh pr view, gh pr diff, gh pr checks, gh run view --log-failed, gh api); without commands, use the GitHub app. ' +
          'Never open GitHub in the browser or ask someone to sign in to GitHub on your screen: a private repository shows up as "not found" there, and the team login is already in git, in gh and in the app.'
      : ''
  }

  protected semTerminal(agente: Agent) {
    if (agente.acessos.comandos === 'escrever') return ''
    const quem = agente.responsavelId ? this.db.pessoa(agente.responsavelId)?.nome : null
    return `You do not run terminal commands: your "comandos" access is ${agente.acessos.comandos ?? 'none'}. Without it you cannot clone, install, run tests, open a zip or use git and gh. If the work needs that, say exactly this and who grants it: ${quem ?? 'whoever looks after you'}, in Team › ${agente.nome} › Access, turning on "comandos". Do not say the tool vanished, do not try it through the browser and, if a colleague has the access, hand the terminal part to them.`
  }

  protected incidenteDoTime(agente: Agent, ws: Workspace) {
    const principal = ws.ajustes.principalId ? this.db.agente(ws.ajustes.principalId) : null
    const quemFala =
      principal && principal.id !== agente.id
        ? `If it is something only the person can solve (a GitHub key, turning the computer back on, the AI account), tell @${principal.nome} once, with the exact error; they are the one who talks to the person.`
        : 'You are the one who talks to the person: gather what the colleagues report into a single notice, with the exact error and what they need to do, and do not repeat it.'
    return `A machine down, GitHub refusing or an AI account at its limit for the whole team is a single incident. broto shows the machine and the disk in Home › Problems and resumes automatic work by itself when the machine or the account comes back. Do not schedule returns to check again, do not write "still stuck" and do not count the same blocker twice: say in one line where it stopped and finish. ${quemFala}`
  }

  protected gestaoDe(agente: Agent, ws: Workspace) {
    const acesso = effectiveAccess(agente, 'gestao', ws.ajustes.principalId)
    if (acesso === 'nenhum') return ''
    if (acesso === 'ler')
      return '\nYou can see the whole team (ver_time, ver_agente, ver_acessos, historico_de_mudancas), but not change anything: for changes, suggest them to the person.'
    return [
      "\nYou are the team's right hand: you see and manage everything, always within what the person who asked can do.",
      'To understand: ver_time, ver_agente, ver_acessos, historico_de_mudancas. To act: criar_agente, alterar_agente, alterar_ajustes, agendar_rotina_para, gerir_pessoas, gerir_cargos, gerir_setores, gerir_cofre, gerir_apps, gerir_maquinas, mandar_fazer (without waiting) or chamar_agente (waiting).',
      'Secrets never pass through you: vault values, tokens and app addresses only through the screen. Deleting from the vault, an app or a machine cannot be undone and only goes through a proposal.',
      `An agent name is short and human, easy to call with @ (like ${suggestNames(this.db.agentes(ws.id).map((a) => a.nome)).join(', ')}). What it does goes in the role, never in the name: no "Dev SIM 1". For two identical agents, two different names.`,
      'Read before changing. Change only what was asked and give the reason. Several changes at once, reorganizations or anything the person may not want: use propor_mudancas and let them decide.',
      'Everything goes to the change history and can be undone.',
      'After changing the access or instructions of several agents, check with ver_time and report only what the tools confirmed: never say you changed four when the tool changed one.',
    ].join(' ')
  }

  protected memoriaDe(agente: Agent) {
    if ((agente.acessos.memoria ?? 'nenhum') === 'nenhum') return ''
    const ms = this.db.memorias(agente.id, 'active')
    const regra =
      'When the person asks you to remember something, or corrects you in a way that holds forever, use the memorizar tool.'
    if (!ms.length) return `\n${regra}`
    const { mostra, fora } = indiceDaMemoria(ms.map((m) => m.texto))
    const resto = fora
      ? `\n(There are ${fora} more older memories. Before acting on a subject that may have a rule of yours, use buscar_memoria.)`
      : ''
    return `\nWhat you already know (your memory):\n${mostra.map((t) => `- ${t}`).join('\n')}${resto}\n${regra}`
  }

  protected memoriaDaVez(agente: Agent, pedido: string) {
    if ((agente.acessos.memoria ?? 'nenhum') === 'nenhum') return ''
    const textos = this.db.memorias(agente.id, 'active').map((m) => m.texto)
    const { fora } = indiceDaMemoria(textos)
    if (!fora) return ''
    const achadas = memoriasQueCombinam(textos.slice(0, fora), pedido, {
      limite: MEMORIAS_DA_VEZ,
      termosMinimos: 2,
      tamanhoDoTermo: 4,
    })
    if (!achadas.length) return ''
    return `\n\nFrom your older memories, related to this request:\n${achadas.map((t) => `- ${t.slice(0, 300)}`).join('\n')}`
  }

  protected habilidadesDe(agente: Agent) {
    if ((agente.acessos.memoria ?? 'nenhum') === 'nenhum') return ''
    const hs = this.db
      .habilidades(agente.workspaceId)
      .filter((h) => !h.agenteId || h.agenteId === agente.id)
      .slice(0, 30)
    if (!hs.length) return ''
    return `\nTeam skills (follow the steps with usar_habilidade when the request matches):\n${hs
      .map((h) => `- /${h.nome}: ${h.titulo}${h.descricao ? ` (${h.descricao})` : ''}`)
      .join('\n')}`
  }

  protected cerebroDe(agente: Agent) {
    const acesso = agente.acessos.wiki ?? 'nenhum'
    if (acesso === 'nenhum') return ''
    const ws = this.db.workspace(agente.workspaceId)
    if (!ws) return ''
    const r = ws.ajustes.cerebro
    const notas = this.db
      .paginas(agente.workspaceId)
      .filter((n) => n.estado === 'active' && (!n.setorId || n.setorId === agente.setorId))
    const linhas: string[] = []
    for (const t of r.tipos) {
      const deste = notas.filter((n) => n.tipo === t.id)
      if (!deste.length) continue
      const mostra = deste.slice(0, 6).map((n) => n.slug)
      linhas.push(
        `- ${t.id} (${t.nome}, ${deste.length}): ${mostra.join(', ')}${deste.length > 6 ? ', …' : ''}`,
      )
    }
    const soltas = notas.filter((n) => !r.tipos.some((t) => t.id === n.tipo))
    if (soltas.length)
      linhas.push(
        `- nota (untyped, ${soltas.length}): ${soltas
          .slice(0, 6)
          .map((n) => n.slug)
          .join(', ')}`,
      )
    const fixadas = notas
      .filter((n) => n.fixada)
      .slice(0, 5)
      .map((n) => `- ${n.slug}: ${n.titulo}${n.resumo ? ` (${n.resumo})` : ''}`)
    const escreve = acesso === 'escrever'
    const tiposEscrita = r.tipos.filter((t) => t.escrita !== 'pessoas').map((t) => t.id)
    const protocolo = [
      r.lerAntes
        ? 'Before acting on a team subject, search the brain with buscar_cerebro and read only the section you need with ler_nota.'
        : 'Use buscar_cerebro when you need something the team recorded.',
      escreve && r.escreverDepois && tiposEscrita.length
        ? `When you finish something that holds for the team (rule, decision, how-to, solved problem), record it with escrever_nota in one of these types: ${tiposEscrita.join(', ')}. One note per subject; update instead of repeating.`
        : '',
      escreve ? 'Never record passwords, keys, documents or personal data.' : '',
      escreve && r.nuncaGuardar.length ? `The team also does not keep: ${r.nuncaGuardar.join(', ')}.` : '',
    ]
      .filter(Boolean)
      .join(' ')
    if (!notas.length) return `\nThe team brain is still empty. ${protocolo}`
    return `\nTeam brain (${notas.length} notes; type: addresses):\n${linhas.join('\n')}${fixadas.length ? `\nPinned:\n${fixadas.join('\n')}` : ''}\n${protocolo}`
  }

  protected novidades(ws: Workspace, agente: Agent) {
    const desde = agora() - 86_400_000
    const nome = (id: Id) => this.db.agente(id)?.nome ?? '?'
    const execs = this.db
      .execucoes(ws.id, { limite: 40 })
      .filter((x) => x.criadoEm >= desde && x.agenteId !== agente.id)
      .map((x) => `- ${nome(x.agenteId)}: ${x.titulo} (${x.estado})`)
    const aps = this.db
      .aprovacoes(ws.id, 'pending')
      .map((a) => `- ${nome(a.agenteId)} is waiting for an OK: ${a.titulo}`)
    const ents = this.db
      .entregas(ws.id, 10)
      .filter((x) => x.criadoEm >= desde)
      .map((x) => `- ${nome(x.agenteId)} delivered ${x.titulo}`)
    const linhas = [...aps, ...execs.slice(0, 20), ...ents]
    return [
      linhas.length
        ? `Last 24 hours:\n${linhas.join('\n')}`
        : 'In the last 24 hours the colleagues did not work.',
    ].join('\n')
  }

  protected linhasDa(conversaId: Id, threadId: Id | null): LinhaConversa[] {
    const msgs = this.db.mensagens(conversaId, threadId ? { threadId } : { limite: 300 })
    return msgs
      .filter((m) => m.texto || m.partes.some((p) => p.tipo === 'attachment' || p.tipo === 'delivery'))
      .map((m) => ({
        id: m.id,
        em: m.criadoEm,
        autor: this.nomeDo(m.autorTipo, m.autorId),
        texto: [m.texto, linhaDeAnexos(m.partes)].filter(Boolean).join('\n'),
      }))
  }
}

export const MEMORIA_INTEIRA_ATE = 2400
export const MEMORIAS_DA_VEZ = 4

export function indiceDaMemoria(textos: string[]) {
  let total = 0
  const mostra: string[] = []
  for (const t of [...textos].reverse()) {
    if (total + t.length > MEMORIA_INTEIRA_ATE && mostra.length >= 5) break
    total += t.length
    mostra.unshift(t)
  }
  return { mostra, fora: textos.length - mostra.length }
}

export function linhaDeAnexos(partes: Part[]) {
  const as = partes.filter((p): p is Extract<Part, { tipo: 'attachment' }> => p.tipo === 'attachment')
  const entregas = partes
    .filter((p): p is Extract<Part, { tipo: 'delivery' }> => p.tipo === 'delivery')
    .map((p) => `${receivedDeliveryPath(p)} (${p.titulo})`)
  const linhaEntregas = entregas.length ? `[Deliveries in your folder: ${entregas.join('; ')}]` : ''
  if (!as.length) return linhaEntregas
  const um = (a: (typeof as)[number]) => {
    const base = `${receivedPath(a)} (${a.mime}, ${readableSize(a.tamanho)})`
    if (!a.voz) return base
    const seg = Math.round(a.voz.duracaoMs / 1000)
    return a.voz.transcrita
      ? `${base}, voice message of ${seg}s; the message text is what was said`
      : `${base}, voice message of ${seg}s without a transcript: say you could not listen to it and ask for it in writing`
  }
  return [`[Attachments in your folder: ${as.map(um).join('; ')}]`, linhaEntregas].filter(Boolean).join('\n')
}

export function ehDaOpenAi(base: string) {
  let host: string
  try {
    host = new URL(base).hostname
  } catch {
    return false
  }
  return host === 'openai.com' || host.endsWith('.openai.com')
}
