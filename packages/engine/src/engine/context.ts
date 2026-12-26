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
} from '@broto/types'
import { AccountError, ProviderError } from '../accountError'
import { providerWithAccounts } from '../accounts'
import { appOficial } from '../apps'
import { coreTranslator } from '../catalogs/core'
import { thatMemoriesMatch } from '../combinaThatMemory'
import type { Provider } from '../history'
import type { ConversationLine } from '../memory'
import { ENVELOPE_RULE } from '../outsideContent'
import { anthropic } from '../providers/anthropic'
import { cliProvider, cliText } from '../providers/clis'
import { demo } from '../providers/demo'
import { openai } from '../providers/openai'
import { isFromOpenAi } from '../providers/openaiResponses'
import type { NetworkOptions } from '../safeDestination'
import { teamRules } from '../teamRules'
import { hideSecrets } from '../tools/common'
import { BaseEngine } from './base'
import { now } from './common'

const AS_WRITE = [
  'How to write: short, direct sentences, like a coworker. No em dash (—): use a period or a comma. No bold on every line, no lists for a single item.',
  'When the person has already decided, do it. Do not repeat the plan you already showed or ask for the same confirmation again.',
  'Ask only what blocks you and has no reasonable default: at most one question per message.',
  'If a tool or permission is missing, say exactly which one and what the person can do. Never invent a menu or a setting you have not seen.',
  "Do not look at the person's folders outside your own unless they ask, and do not mention projects you saw in passing.",
].join('\n')

const RESPONSE_LANGUAGE: Record<WorkspaceLanguage, string> = {
  'pt-BR': 'Responda em português do Brasil.',
  en: 'Answer in English.',
  es: 'Responde en español.',
}

const aptOf = (programs: string[]) =>
  programs.includes('sudo apt')
    ? ' and system packages with sudo apt-get install -y'
    : programs.includes('apt (root)')
      ? ' and system packages with apt-get install -y'
      : ''

export function asTheComputer(m: Pick<Machine, 'tipo' | 'sistema'> | null) {
  const only = m?.sistema?.so ?? ''
  if (m?.sistema?.tela === false)
    return m.sistema.navegador
      ? 'Your computer has no desktop, but it has a browser: it runs windowless, only yours, with your profile. browser_open opens the page; browser_read, browser_click and browser_fill act inside it; screen_view shows the open page, and mouse and keyboard act inside it. Programs with a window do not open here, and ask_help_on_screen is no use, because there is no screen for the person to take over: ask for what only they can do in the conversation. Never say you have no screen or browser without first trying browser_open.'
      : 'Your computer has no desktop and no browser: read pages with open_page and work through commands. If the work needs a browser, ask whoever looks after the machine to install Google Chrome or Chromium on it.'
  if (!only || /^linux/i.test(only))
    return 'You have a computer of your own, with a 1280×800 screen and a Linux desktop: a top bar with the applications menu and the open windows, a dock at the bottom with browser, files and terminal. A program with a window that you start with run_command opens on this screen.'
  const name = /^darwin/i.test(only) ? 'macOS' : /^win/i.test(only) ? 'Windows' : 'its system'
  return `You use a real computer (${name}): screen_view shows its screen, and mouse and keyboard act on the open apps of whoever lent it, so check before clicking and do not close what you did not open. browser_open opens a browser only yours, with your profile, next to the person's apps.`
}

export function oMachineAThatHas(m: Pick<Machine, 'tipo' | 'sistema'> | null) {
  const sis = m?.sistema
  if (!sis) return ''
  const programs = (sis.programas ?? [])
    .filter((p) => typeof p === 'string' && /^[\w.+ ()-]{1,30}$/.test(p))
    .slice(0, 20)
  const only = /^linux/i.test(sis.so)
    ? 'Linux'
    : /^darwin/i.test(sis.so)
      ? 'macOS'
      : /^win/i.test(sis.so)
        ? 'Windows'
        : sis.so.slice(0, 30)
  const parts = [
    `Your computer runs ${only}${programs.length ? ` and already has ${programs.join(', ')}` : ''}.`,
    m.tipo === 'connected'
      ? "It is a person's computer: install only what the work needs, inside your folder, and ask before touching the system."
      : 'You can install whatever the work needs: project dependencies (npm, pnpm, yarn, bun, pip in a venv: python3 -m venv .venv), ' +
        `global tools with npm i -g (they stay in your folder)${aptOf(programs)}. ` +
        'Clone and run projects in your folder, without asking permission for that. A program the whole team uses (bun, gh): look first in compartilhada/.ferramentas/bin, which is on the PATH, and if it is missing, install it there once.',
    'Long-running dev servers, builds or tests: use process_start and carry on with the conversation; you are notified when it finishes.',
  ]
  return parts.join(' ')
}

const SERVER_PROGRAMS = ['git', 'gh', 'node', 'npm', 'bun', 'python3', 'curl', 'tar']

let serverPrograms: { lista: string[]; em: number } | null = null

export function oServerOThatHas(has: (program: string) => boolean = (p) => Boolean(Bun.which(p))) {
  if (!serverPrograms || Date.now() - serverPrograms.em > 10 * 60_000)
    serverPrograms = { lista: SERVER_PROGRAMS.filter(has), em: Date.now() }
  const already = serverPrograms.lista
  const miss = SERVER_PROGRAMS.filter((p) => !already.includes(p))
  return [
    `Your commands run on the broto server, in your folder${already.length ? `, and it already has ${already.join(', ')}` : ''}.${miss.length ? ` It does not have ${miss.join(', ')}.` : ''}`,
    'Missing a program? Install it without asking permission, in your folder: npm i -g <package> lands in .ferramentas/, and a binary downloaded from the official site goes in .ferramentas/bin (gh comes from github.com/cli/cli/releases, linux_amd64 or linux_arm64 according to uname -m); both folders are already on the PATH. A program the whole team uses (bun, gh): look first in compartilhada/.ferramentas/bin, which is also on the PATH, and if it is missing, install it there once, so nobody installs it again. Project dependencies with npm, pnpm, yarn or bun, and Python in a venv (python3 -m venv .venv). Clone and run projects in your folder.',
    'Long-running dev servers, builds or tests: use process_start and carry on with the conversation; you are notified when it finishes.',
  ].join(' ')
}

export { isFromOpenAi }

export abstract class ContextEngine extends BaseEngine {
  provider(agent: Agent, onUseAccount?: (accountId: Id, from?: string) => void): Provider {
    const bare = this.bareProvider(agent, onUseAccount)
    return {
      responde: async (request) => {
        try {
          return await bare.responde(request)
        } catch (error) {
          if (error instanceof ProviderError) throw error.masked((t) => hideSecrets(agent.id, t))
          throw error
        }
      },
    }
  }

  private bareProvider(agent: Agent, onUseAccount?: (accountId: Id, from?: string) => void): Provider {
    if (this.o.provedorDe) return this.o.provedorDe(agent)
    const ws = agent.workspaceId
    switch (agent.provedor) {
      case 'demo':
        return demo(this.languageOf(agent))
      case 'anthropic': {
        const old = () => {
          const k = this.o.chave(ws, 'ANTHROPIC_API_KEY')
          if (!k) throw new AccountError('sem_conta', 'Anthropic', 'no ANTHROPIC_API_KEY')
          return anthropic(k)
        }
        if (!this.o.contas) return old()
        return providerWithAccounts(agent, this.o.contas, (c) => anthropic(c.chave), old, onUseAccount)
      }
      case 'openai': {
        const language = this.timeLanguage(null, agent)
        const ofVault = this.o.chave(ws, 'OPENAI_BASE_URL')
        const base = ofVault ?? this.o.openaiBase ?? 'https://api.openai.com/v1'
        const ofRealVault = ofVault !== undefined && ofVault !== this.o.openaiBase ? ofVault : undefined
        const oldNetwork: NetworkOptions | undefined = ofRealVault
          ? (this.o.redeContasIa?.(ofRealVault) ?? { excecoes: [] })
          : undefined
        const old = () => {
          const k = this.o.chave(ws, 'OPENAI_API_KEY')
          const withheld = ofRealVault === undefined && this.o.openaiKeyWithheld?.(ws)
          if (!k && (isFromOpenAi(base) || withheld))
            throw new AccountError('sem_conta', 'OpenAI', 'no OPENAI_API_KEY')
          return openai(base, k, { idioma: language, ...(oldNetwork ? { rede: oldNetwork } : {}) })
        }
        if (!this.o.contas) return old()
        return providerWithAccounts(
          agent,
          this.o.contas,
          (c) =>
            c.enderecoBase && this.o.redeContasIa
              ? openai(c.enderecoBase, c.chave, {
                  idioma: language,
                  rede: this.o.redeContasIa(c.enderecoBase),
                })
              : openai(c.enderecoBase ?? base, c.chave, { idioma: language }),
          old,
          onUseAccount,
        )
      }
      case 'ollama':
        return openai(`${this.o.chave(ws, 'OLLAMA_URL') ?? this.o.ollamaUrl}/v1`, undefined, {
          local: true,
          idioma: this.timeLanguage(null, agent),
        })
      case 'claude-code':
      case 'codex':
        return cliProvider(agent.provedor, agent, this.o, this.db.hasServerOwner(ws), onUseAccount)
    }
  }

  protected languageOf(agent: Agent) {
    return agent.responsavelId ? this.db.person(agent.responsavelId)?.idioma : undefined
  }

  protected timeLanguage(personId: Id | null | undefined, agent?: Agent | null): WorkspaceLanguage {
    return (
      (personId ? this.db.person(personId)?.idioma : undefined) ??
      (agent ? this.languageOf(agent) : undefined) ??
      'en'
    )
  }

  monthSpent(ws: Workspace, agentId?: Id) {
    const start = new Date()
    start.setDate(1)
    start.setHours(0, 0, 0, 0)
    let total = 0
    for (const u of this.db.usage(ws.id, start.getTime())) {
      if (agentId && u.agenteId !== agentId) continue
      const a = this.db.agent(u.agenteId)
      if (!a) continue
      total += cost(a.provedor, a.modelo, u.entrada, u.saida, ws.ajustes.precos) ?? 0
    }
    return total
  }

  personSpent(ws: Workspace, personId: Id) {
    let total = 0
    const cache = new Map<Id, Agent | null>()
    for (const e of this.db.runsSince(ws.id, monthStart())) {
      if (!cache.has(e.agenteId)) cache.set(e.agenteId, this.db.agent(e.agenteId))
      const a = cache.get(e.agenteId)
      if ((e.pessoaId ?? a?.responsavelId) !== personId || !a) continue
      total += costForLimit(a.provedor, a.modelo, e.tokensEntrada, e.tokensSaida, ws.ajustes.precos)
    }
    return total
  }

  usageByAgent(ws: Workspace) {
    const lines = new Map<Id, { gasto: number; execucoes: number }>()
    const cache = new Map<Id, Agent | null>()
    for (const e of this.db.runsSince(ws.id, monthStart())) {
      if (!cache.has(e.agenteId)) cache.set(e.agenteId, this.db.agent(e.agenteId))
      const a = cache.get(e.agenteId)
      if (!a) continue
      const l = lines.get(a.id) ?? { gasto: 0, execucoes: 0 }
      l.gasto += cost(a.provedor, a.modelo, e.tokensEntrada, e.tokensSaida, ws.ajustes.precos) ?? 0
      if (e.estado !== 'queued' && e.estado !== 'running') l.execucoes++
      lines.set(a.id, l)
    }
    return this.db.agents(ws.id).map((a) => ({
      agenteId: a.id,
      nome: a.nome,
      gasto: lines.get(a.id)?.gasto ?? 0,
      execucoes: lines.get(a.id)?.execucoes ?? 0,
      limiteMensal: a.limiteMensal,
      limiteExecucoes: a.limiteExecucoes,
    }))
  }

  protected runBlock(agent: Agent, ws: Workspace, language?: WorkspaceLanguage): string | null {
    const limit = agent.limiteExecucoes
    if (limit === null) return null
    const { t } = coreTranslator(language)
    const done = this.usageByAgent(ws).find((u) => u.agenteId === agent.id)?.execucoes ?? 0
    const month = new Date().toISOString().slice(0, 7)
    const notify = (level: string, summary: string) => {
      const k = `${ws.id}:agente-exec:${agent.id}:${month}:${level}`
      if (this.avisosDeLimite.has(k)) return
      this.avisosDeLimite.add(k)
      this.db.register({
        workspaceId: ws.id,
        tipo: 'limite.agente',
        atorTipo: 'system',
        atorId: null,
        resumo: summary,
        dados: { agenteId: agent.id, medida: 'execucoes', uso: done, limite: limit, nivel: level },
      })
    }
    if (done >= limit) {
      notify('100', t('limite.agenteExecucoes.parou', { nome: agent.nome, lim: limit }))
      return t('limite.agenteExecucoes.bloqueio', { nome: agent.nome, lim: limit })
    }
    if (done >= limit * 0.8)
      notify('80', t('limite.agenteExecucoes.aviso', { nome: agent.nome, feitas: done, lim: limit }))
    return null
  }

  block(agent: Agent, ws: Workspace, personId: Id | null = null): string | null {
    const language = this.timeLanguage(personId, agent)
    const { t } = coreTranslator(language)
    if (agent.pausado) return t('limite.pausado', { nome: agent.nome })
    const notCan = this.runBlock(agent, ws, language)
    if (notCan) return notCan
    if (agent.limiteMensal !== null && this.monthSpent(ws, agent.id) >= agent.limiteMensal)
      return t('limite.agenteMensal', { nome: agent.nome, valor: agent.limiteMensal.toFixed(2) })
    if (ws.ajustes.tetoMensal !== null && this.monthSpent(ws) >= ws.ajustes.tetoMensal)
      return t('limite.teto', { valor: ws.ajustes.tetoMensal.toFixed(2) })
    const m = personId ? this.db.member(ws.id, personId) : null
    if (m) {
      const limit = limitOf(m, ws.ajustes.limites).valor
      if (limit !== null) {
        const spent = this.personSpent(ws, m.id)
        const month = new Date().toISOString().slice(0, 7)
        const notify = (level: string, summary: string) => {
          const k = `${ws.id}:${m.id}:${month}:${level}`
          if (this.avisosDeLimite.has(k)) return
          this.avisosDeLimite.add(k)
          this.db.register({
            workspaceId: ws.id,
            tipo: 'limite.pessoa',
            atorTipo: 'system',
            atorId: null,
            resumo: summary,
            dados: { pessoaId: m.id, gasto: spent, limite: limit, nivel: level },
          })
          this.notify(ws.id, { tipo: 'membros' })
        }
        if (spent >= limit) {
          notify('100', t('limite.pessoa.chegou', { nome: m.nome, valor: limit.toFixed(2) }))
          if (ws.ajustes.limites.noLimite === 'parar')
            return t('limite.pessoa.bloqueio', { nome: m.nome, valor: limit.toFixed(2) })
        } else if (ws.ajustes.limites.aviso80 && spent >= limit * 0.8)
          notify('80', t('limite.pessoa.aviso80', { nome: m.nome, valor: limit.toFixed(2) }))
      }
    }
    return null
  }

  protected nameOf(type: string, id: Id | null) {
    if (!id) return 'System'
    return (type === 'agent' ? this.db.agent(id)?.nome : this.db.person(id)?.nome) ?? '?'
  }

  protected system(agent: Agent, ws: Workspace) {
    const language =
      ws.ajustes.linguagem === 'simples'
        ? 'Speak plainly, without technical jargon, as if to someone who does not program.'
        : 'You may use technical terms, commands and file paths.'
    const other = this.db
      .agents(ws.id)
      .filter((a) => a.id !== agent.id)
      .map((a) => `${a.nome} (${a.funcao || 'no role'})`)
      .join(', ')
    return [
      `You are ${agent.nome}, ${agent.funcao || 'an agent'} of the team "${ws.nome}" on broto.chat.`,
      `${RESPONSE_LANGUAGE[this.languageOf(agent) ?? 'en']} Start with the result, in 2 or 3 short sentences; details only if asked.`,
      language,
      AS_WRITE,
      cliText(agent, Boolean(agent.maquinaId)),
      agent.maquinaId
        ? `${asTheComputer(this.db.machine(agent.maquinaId))} For sites that ask for a login or clicks, open them in the browser (browser_open); read the page from the inside (browser_read) and click or fill by name (browser_click, browser_fill); when that is not enough, look at the screen (screen_view) and use mouse and keyboard. Commands run on it. Passwords and keys come from the vault (cofre_listar; cofre_digitar types the user or password straight into the page field with campo_da_pagina; run_command with secrets); if one is missing, ask for it with cofre_pedir, never in the conversation. When only a person can do something on the screen (sign in to an account, a code from their phone, a robot check), leave the right page open and use ask_help_on_screen: they take over, do it and hand back, and you carry on from where they stopped. A page that arrives empty or with only the title usually builds its content in the browser: open it with browser_open instead of open_page. What the browser downloads (spreadsheet, PDF, report) you see with browser_downloads and hand over in the conversation with deliver_downloaded; never say you cannot bring a download without trying.`
        : 'You have a computer of your own: a work folder where you can read and write files.',
      agent.maquinaId
        ? oMachineAThatHas(this.db.machine(agent.maquinaId))
        : agent.acessos.commands === 'write'
          ? oServerOThatHas()
          : '',
      this.withoutTerminal(agent),
      `In your folder, compartilhada/ is the same for all agents ${agent.maquinaId ? 'of this computer' : 'of the team'}: look there before cloning a repository or downloading something large, and put there what the others will use (repositories, data, tools). Never put passwords, keys, .env or logins there.`,
      agent.acessos.tasks === 'write'
        ? 'Work of more than a few steps (investigating, building or fixing a project, reviewing a lot of things): use work_in_background, say in one line what you will do and end your turn; the report arrives in the conversation when it is done.'
        : '',
      agent.acessos.commands === 'write'
        ? 'Before long work (a board task, background work or a request with several steps), start by restating the goal in your own words, in one sentence. To change code in a repository, prepare your own copy with prepare_copy (a branch and a folder only yours) and remove it with remove_copy after the PR. In a repository with broto.json (the project contract): run check_project before saying you are done and before opening a PR; the PR only goes out with the contract passing, and you fix the cause instead of working around it. At levels 2 and 3, the PR only merges with the verdict of another agent: whoever did not write the code prepares a copy of the PR branch and runs verify_pr (the gates again, the behavior proven and the diff checked without trusting the description). If you are asked to verify, do not touch the code and give the verdict with the reason. A correction the person makes that holds forever becomes a rule in broto.json (pattern, files and how to fix), not a memory note. You get an ADR number with reserve_adr, never by guessing. A test that also fails on main is not yours: before investigating a failure, read compartilhada/falhas-conhecidas.md; if it is not there, check once on main and write down the test, the reason and the date. Do not create markdown, comments or notes nobody asked for. Refer to each screen by the name in the function map, if the project has one.'
        : '',
      this.teamIncident(agent, ws),
      agent.acessos.tasks === 'write'
        ? "A task that arrived on its own (imported, or coming back to you): before starting, check in #tarefas whether the PM's latest triage gave this work to another colleague or changed the order. If so, stop and say so in one line, instead of doing it in parallel."
        : '',
      agent.acessos.tasks === 'read' || agent.acessos.tasks === 'write'
        ? `You read the task board with view_board (the list, with owner and state) and read_task (one by number). Before stating who handles what or that something has an owner, check the board; say what you did not check.${agent.acessos.tasks === 'write' ? ' To change state, owner or priority, or to archive a duplicate task, use move_task with the reason, instead of asking a person.' : ''}`
        : '',
      'In a channel, @Name in your reply calls the colleague: they read and answer right there. To keep the work moving, finish by calling whoever does the next step (the dev, the QA, the PM). If you say you will come back later, schedule it with schedule_return; if you do not, broto schedules it for you.',
      'When you produce a document, write the file and use the deliver tool.',
      "Risky actions (running commands, sending data) may ask for a person's OK; that is normal, just carry on.",
      ENVELOPE_RULE,
      other ? `Colleagues you can call: ${other}.` : '',
      teamRules(this.db.pages(agent.workspaceId), agent.setorId),
      agent.instrucoes ? `\nInstructions from whoever looks after you:\n${agent.instrucoes}` : '',
      this.memoryOf(agent),
      this.skillsOf(agent),
      this.brainOf(agent),
      ws.ajustes.principalId === agent.id
        ? '\nYou are the main agent of the team: when asked "what is new", summarize what the colleagues did (it comes in the request), starting with what needs the person.'
        : '',
      this.managementOf(agent, ws),
      this.teamGithub(ws),
    ]
      .filter(Boolean)
      .join('\n')
  }

  protected teamGithub(ws: Workspace) {
    const enabled = this.db
      .connections(ws.id)
      .some(
        (c) =>
          c.estado === 'connected' &&
          (c.app === 'github' || c.autenticacao === 'github-app') &&
          appOficial(c),
      )
    return enabled
      ? 'The GitHub connected to the team also works in the terminal: whoever writes in the GitHub app and runs commands clones, commits, pushes and opens PRs with git and gh, including in a private repository, without a key in the vault. Never ask for a GitHub key for that. ' +
          'To read code, PRs, diffs, checks or the log of an Action, use git and gh through run_command (git clone, gh pr view, gh pr diff, gh pr checks, gh run view --log-failed, gh api); without commands, use the GitHub app. ' +
          'Never open GitHub in the browser or ask someone to sign in to GitHub on your screen: a private repository shows up as "not found" there, and the team login is already in git, in gh and in the app.'
      : ''
  }

  protected withoutTerminal(agent: Agent) {
    if (agent.acessos.commands === 'write') return ''
    const who = agent.responsavelId ? this.db.person(agent.responsavelId)?.nome : null
    const { t } = coreTranslator(this.timeLanguage(null, agent))
    return `You do not run terminal commands: your "commands" access is ${agent.acessos.commands ?? 'none'}. Without it you cannot clone, install, run tests, open a zip or use git and gh. If the work needs that, say exactly this and who grants it: ${who ?? 'whoever looks after you'}, in ${t('menu.agentAccess', { nome: agent.nome })}, setting "Terminal" to "${t('menu.readAndWrite')}". Do not say the tool vanished, do not try it through the browser and, if a colleague has the access, hand the terminal part to them.`
  }

  protected teamIncident(agent: Agent, ws: Workspace) {
    const main = ws.ajustes.principalId ? this.db.agent(ws.ajustes.principalId) : null
    const speechWho =
      main && main.id !== agent.id
        ? `If it is something only the person can solve (a GitHub key, turning the computer back on, the AI account), tell @${main.nome} once, with the exact error; they are the one who talks to the person.`
        : 'You are the one who talks to the person: gather what the colleagues report into a single notice, with the exact error and what they need to do, and do not repeat it.'
    const { t } = coreTranslator(this.timeLanguage(null, agent))
    return `A machine down, GitHub refusing or an AI account at its limit for the whole team is a single incident. broto shows the machine and the disk in ${t('menu.inboxProblems')} and resumes automatic work by itself when the machine or the account comes back. Do not schedule returns to check again, do not write "still stuck" and do not count the same blocker twice: say in one line where it stopped and finish. ${speechWho}`
  }

  protected managementOf(agent: Agent, ws: Workspace) {
    const access = effectiveAccess(agent, 'gestao', ws.ajustes.principalId)
    if (access === 'none') return ''
    if (access === 'read')
      return '\nYou can see the whole team (ver_time, ver_agente, ver_acessos, historico_de_mudancas), but not change anything: for changes, suggest them to the person.'
    return [
      "\nYou are the team's right hand: you see and manage everything, always within what the person who asked can do.",
      'To understand: ver_time, ver_agente, ver_acessos, historico_de_mudancas. To act: criar_agente, alterar_agente, alterar_ajustes, agendar_rotina_para, gerir_pessoas, gerir_cargos, gerir_setores, gerir_cofre, gerir_apps, gerir_maquinas, mandar_fazer (without waiting) or call_agent (waiting).',
      'Secrets never pass through you: vault values, tokens and app addresses only through the screen. Deleting from the vault, an app or a machine cannot be undone and only goes through a proposal.',
      `An agent name is short and human, easy to call with @ (like ${suggestNames(this.db.agents(ws.id).map((a) => a.nome)).join(', ')}). What it does goes in the role, never in the name: no "Dev SIM 1". For two identical agents, two different names.`,
      'Read before changing. Change only what was asked and give the reason. Several changes at once, reorganizations or anything the person may not want: use propor_mudancas and let them decide.',
      'Everything goes to the change history and can be undone.',
      'After changing the access or instructions of several agents, check with ver_time and report only what the tools confirmed: never say you changed four when the tool changed one.',
    ].join(' ')
  }

  protected memoryOf(agent: Agent) {
    if ((agent.acessos.memory ?? 'none') === 'none') return ''
    const ms = this.db.memories(agent.id, 'active')
    const rule =
      'When the person asks you to remember something, or corrects you in a way that holds forever, use the memorize tool.'
    if (!ms.length) return `\n${rule}`
    const { mostra, fora } = memoryIndex(ms.map((m) => m.texto))
    const rest = fora
      ? `\n(There are ${fora} more older memories. Before acting on a subject that may have a rule of yours, use search_memory.)`
      : ''
    return `\nWhat you already know (your memory):\n${mostra.map((t) => `- ${t}`).join('\n')}${rest}\n${rule}`
  }

  protected timeMemory(agent: Agent, request: string) {
    if ((agent.acessos.memory ?? 'none') === 'none') return ''
    const texts = this.db.memories(agent.id, 'active').map((m) => m.texto)
    const { fora } = memoryIndex(texts)
    if (!fora) return ''
    const found = thatMemoriesMatch(texts.slice(0, fora), request, {
      limite: TIME_MEMORIES,
      termosMinimos: 2,
      tamanhoDoTermo: 4,
    })
    if (!found.length) return ''
    return `\n\nFrom your older memories, related to this request:\n${found.map((t) => `- ${t.slice(0, 300)}`).join('\n')}`
  }

  protected skillsOf(agent: Agent) {
    if ((agent.acessos.memory ?? 'none') === 'none') return ''
    const hs = this.db
      .skills(agent.workspaceId)
      .filter((h) => !h.agenteId || h.agenteId === agent.id)
      .slice(0, 30)
    if (!hs.length) return ''
    return `\nTeam skills (follow the steps with use_skill when the request matches):\n${hs
      .map((h) => `- /${h.nome}: ${h.titulo}${h.descricao ? ` (${h.descricao})` : ''}`)
      .join('\n')}`
  }

  protected brainOf(agent: Agent) {
    const access = agent.acessos.wiki ?? 'none'
    if (access === 'none') return ''
    const ws = this.db.workspace(agent.workspaceId)
    if (!ws) return ''
    const r = ws.ajustes.cerebro
    const notes = this.db
      .pages(agent.workspaceId)
      .filter((n) => n.estado === 'active' && (!n.setorId || n.setorId === agent.setorId))
    const lines: string[] = []
    for (const t of r.tipos) {
      const ofThis = notes.filter((n) => n.tipo === t.id)
      if (!ofThis.length) continue
      const show = ofThis.slice(0, 6).map((n) => n.slug)
      lines.push(
        `- ${t.id} (${t.nome}, ${ofThis.length}): ${show.join(', ')}${ofThis.length > 6 ? ', …' : ''}`,
      )
    }
    const loose = notes.filter((n) => !r.tipos.some((t) => t.id === n.tipo))
    if (loose.length)
      lines.push(
        `- nota (untyped, ${loose.length}): ${loose
          .slice(0, 6)
          .map((n) => n.slug)
          .join(', ')}`,
      )
    const pinned = notes
      .filter((n) => n.fixada)
      .slice(0, 5)
      .map((n) => `- ${n.slug}: ${n.titulo}${n.resumo ? ` (${n.resumo})` : ''}`)
    const write = access === 'write'
    const writingTypes = r.tipos.filter((t) => t.escrita !== 'pessoas').map((t) => t.id)
    const protocol = [
      r.lerAntes
        ? 'Before acting on a team subject, search the brain with search_brain and read only the section you need with read_note.'
        : 'Use search_brain when you need something the team recorded.',
      write && r.escreverDepois && writingTypes.length
        ? `When you finish something that holds for the team (rule, decision, how-to, solved problem), record it with write_note in one of these types: ${writingTypes.join(', ')}. One note per subject; update instead of repeating.`
        : '',
      write ? 'Never record passwords, keys, documents or personal data.' : '',
      write && r.nuncaGuardar.length ? `The team also does not keep: ${r.nuncaGuardar.join(', ')}.` : '',
    ]
      .filter(Boolean)
      .join(' ')
    if (!notes.length) return `\nThe team brain is still empty. ${protocol}`
    return `\nTeam brain (${notes.length} notes; type: addresses):\n${lines.join('\n')}${pinned.length ? `\nPinned:\n${pinned.join('\n')}` : ''}\n${protocol}`
  }

  protected news(ws: Workspace, agent: Agent) {
    const since = now() - 86_400_000
    const name = (id: Id) => this.db.agent(id)?.nome ?? '?'
    const runs = this.db
      .runs(ws.id, { limite: 40 })
      .filter((x) => x.criadoEm >= since && x.agenteId !== agent.id)
      .map((x) => `- ${name(x.agenteId)}: ${x.titulo} (${x.estado})`)
    const apps = this.db
      .approvals(ws.id, 'pending')
      .map((a) => `- ${name(a.agenteId)} is waiting for an OK: ${a.titulo}`)
    const entries = this.db
      .deliveries(ws.id, 10)
      .filter((x) => x.criadoEm >= since)
      .map((x) => `- ${name(x.agenteId)} delivered ${x.titulo}`)
    const lines = [...apps, ...runs.slice(0, 20), ...entries]
    return [
      lines.length
        ? `Last 24 hours:\n${lines.join('\n')}`
        : 'In the last 24 hours the colleagues did not work.',
    ].join('\n')
  }

  protected linesOf(conversationId: Id, threadId: Id | null): ConversationLine[] {
    const msgs = this.db.messages(conversationId, threadId ? { threadId } : { limite: 300 })
    return msgs
      .filter((m) => m.texto || m.partes.some((p) => p.tipo === 'attachment' || p.tipo === 'delivery'))
      .map((m) => ({
        id: m.id,
        em: m.criadoEm,
        autor: this.nameOf(m.autorTipo, m.autorId),
        texto: [m.texto, attachmentLine(m.partes)].filter(Boolean).join('\n'),
      }))
  }
}

export const WHOLE_MEMORY_UNTIL = 2400
export const TIME_MEMORIES = 4

export function memoryIndex(texts: string[]) {
  let total = 0
  const show: string[] = []
  for (const t of [...texts].reverse()) {
    if (total + t.length > WHOLE_MEMORY_UNTIL && show.length >= 5) break
    total += t.length
    show.unshift(t)
  }
  return { mostra: show, fora: texts.length - show.length }
}

export function attachmentLine(parts: Part[]) {
  const as = parts.filter((p): p is Extract<Part, { tipo: 'attachment' }> => p.tipo === 'attachment')
  const deliveries = parts
    .filter((p): p is Extract<Part, { tipo: 'delivery' }> => p.tipo === 'delivery')
    .map((p) => `${receivedDeliveryPath(p)} (${p.titulo})`)
  const deliveryLine = deliveries.length ? `[Deliveries in your folder: ${deliveries.join('; ')}]` : ''
  if (!as.length) return deliveryLine
  const um = (a: (typeof as)[number]) => {
    const base = `${receivedPath(a)} (${a.mime}, ${readableSize(a.tamanho)})`
    if (!a.voz) return base
    const sec = Math.round(a.voz.duracaoMs / 1000)
    return a.voz.transcrita
      ? `${base}, voice message of ${sec}s; the message text is what was said`
      : `${base}, voice message of ${sec}s without a transcript: say you could not listen to it and ask for it in writing`
  }
  return [`[Attachments in your folder: ${as.map(um).join('; ')}]`, deliveryLine].filter(Boolean).join('\n')
}
