import {
  type Access,
  type Agent,
  type Proposal,
  type Risk,
  type Run,
  scoreNote,
  TOOL_GROUPS,
} from '@broto/types'
import {
  agent,
  agentByName,
  appConnection,
  createDelivery,
  createMemory,
  createPage,
  createRoutine,
  createSkill,
  createTask,
  disk,
  register,
  skillName,
  slugName,
  sortPages,
  summaryOf,
} from './criadores'
import { hour, type Plan } from './run'
import {
  agents,
  approvals,
  DAY,
  deliveries,
  demoProposals,
  HOUR,
  messages,
  newId,
  notify,
  now,
  pages,
  people,
  runs,
  skills,
  ws,
} from './state'

export function planeja(e: Run, a: Agent): Plan {
  const request = (
    e.pedido
      .split(/(?:^|\n)(?:Pedido|Request|Tarefa #\d+|Task #\d+|Rotina agendada|Scheduled routine): /)
      .pop() ?? e.pedido
  ).trim()
  const low = request.toLowerCase()
  const access = (g: string): Access => a.acessos[g] ?? 'nenhum'
  const askMatch = request.match(
    /^(?:@\w+\s+)?(?:(?:peça|pede|pedir|pergunte|pergunta)\s+(?:ao|à|a|para o|para a)|(?:ask|tell))\s+([A-ZÀ-Ú][\wÀ-ú]+)\s+(?:para |que |se |to |that |if )?(.+)$/is,
  )
  const requestTarget = askMatch?.[1]
    ? agents.find((x) => x.nome.toLowerCase() === askMatch[1]?.toLowerCase())
    : null
  if (askMatch?.[2] && requestTarget && requestTarget.id !== a.id && access('conversas') !== 'nenhum')
    return {
      passos: [`Understood, this is for ${requestTarget.nome}`],
      delega: { para: requestTarget, pedido: askMatch[2].trim() },
      conclui: () => ({ texto: '' }),
    }
  const without = (group: string, name: string): Plan => ({
    passos: [],
    conclui: () => ({
      texto: `I do not have access to ${name}. If you want me to do this, enable it in **${a.nome} › Access › ${TOOL_GROUPS.find((g) => g.id === group)?.nome}**.`,
    }),
  })

  if (e.rotinaId) {
    return {
      passos: ['Read the routine instructions', 'Gathered what changed since last time', 'Wrote the summary'],
      conclui: () => ({
        texto: `Routine done at ${hour(now())}.\n\n- 3 tasks moved since yesterday (#2 went to review)\n- 1 approval is still waiting for you\n- No errors in the overnight routines\n\nIf you want the detail on any item, call me in the thread.`,
      }),
    }
  }

  if (/\b(entr[ae]|logue|captcha|log ?in|sign ?in)\b.*\b(conta|painel|account|dashboard|panel)\b/.test(low)) {
    return {
      passos: ['Opened the dashboard in the browser', 'The site asked to sign in to the account'],
      textoAntes:
        'The dashboard asks to sign in to the company account, and only you can do that. I left the sign-in page open on my screen.',
      aprova: {
        ferramenta: 'pedir_ajuda_na_tela',
        titulo: 'I need you on the screen: Sign in to the company account on the dashboard',
        resumo: '',
        risco: 'low',
        argumentos: {
          o_que: 'Sign in to the company account on the dashboard',
          detalhe: 'The sign-in page is already open. If it asks for a code, it arrives on your phone.',
        },
      },
      conclui: () => ({
        texto:
          'Thanks! I am inside the dashboard now and I will continue from here: I looked at the screen again and I am going on with what you asked.',
      }),
    }
  }

  if (
    /\b(peça|pede|pedir|precisa d[ae]|ask|request|needs?)\b.*\b(chave|senha|login|token|key|password)\b/.test(
      low,
    )
  ) {
    if (access('cofre') === 'nenhum') return without('cofre', 'the vault')
    const login = /\b(senha|login|password)\b/.test(low)
    const address = request.match(/https?:\/\/[^\s)]+/)?.[0]
    const name = login
      ? address
        ? new URL(address).host
        : 'Site login'
      : (request.match(/\b[A-Z][A-Z0-9_]{2,}\b/)?.[0] ?? 'API_KEY')
    return {
      passos: ['Checked the vault', `Could not find ${name}`],
      textoAntes: `I do not have ${login ? 'that login' : 'that key'} in the vault. Can you store it for me? It goes straight to the vault; I do not see the value.`,
      aprova: {
        ferramenta: 'cofre_pedir',
        titulo: `Request ${login ? 'the login' : 'the key'} "${name}"`,
        resumo: '',
        risco: 'medium',
        argumentos: {
          tipo: login ? 'login' : 'chave',
          nome: name,
          ...(address ? { site: address } : {}),
          motivo: 'to do what you asked',
        },
      },
      conclui: () => ({
        texto: `Thanks! ${name} is in the vault and I can already use it ${login ? 'to sign in to the site, typing on my screen' : 'in my commands'}, without seeing the value.`,
      }),
    }
  }

  if (a.id === ws.ajustes.principalId && /\b(convid|cargo|acesso|invit|role|access)/.test(low)) {
    const email = request.match(/[\w.+-]+@[\w-]+\.[\w.]+/)?.[0] ?? 'marina@broto.chat'
    const julia = people.find((x) => x.id === 'p-julia')
    return {
      passos: ['Checked who can do what (ver_acessos)', 'Put the proposal together'],
      conclui: () => {
        const pr: Proposal = {
          id: newId('pr'),
          workspaceId: ws.id,
          agenteId: a.id,
          execucaoId: e.id,
          conversaId: e.conversaId,
          titulo: 'Organize finance access',
          porque: `Nobody but you sees the spending. A Finance role fixes that; I invite ${email} and give the lead role to Júseiva, who already approves the sales work.`,
          itens: [
            {
              tipo: 'criar_cargo',
              dados: {
                nome: 'Finance',
                cor: 'vert',
                descricao: "Sees everyone's spending and the audit log",
                permissoes: ['custos.ver', 'auditoria.ver'],
              },
            },
            { tipo: 'convidar_pessoa', dados: { email, cargo: 'member' } },
            ...(julia
              ? [
                  {
                    tipo: 'alterar_pessoa' as const,
                    pessoaId: julia.id,
                    alvo: julia.nome,
                    dados: { cargos: [...julia.cargos, 'ct-lider'] },
                  },
                ]
              : []),
          ],
          estado: 'open',
          decididaPor: null,
          decididaEm: null,
          erro: null,
          criadoEm: now(),
        }
        demoProposals.unshift(pr)
        notify({ tipo: 'proposta', proposta: pr })
        return {
          texto:
            'I put together a proposal: a Finance role, the invitation and more access for Júseiva. Nothing changes until you apply it, and everything stays in the history so you can undo it.',
          partes: [{ tipo: 'proposal', propostaId: pr.id }],
        }
      },
    }
  }

  if (
    a.id === ws.ajustes.principalId &&
    /\b(crie|cria|criar|monte|contrate|create|make|hire|build|set up)\b.*\bagen(?:te|t)/.test(low)
  ) {
    const name =
      request.match(/(?:chamad[oa]|called|named)\s+([A-ZÀ-Ú][\wÀ-ú]+)/)?.[1] ??
      request.match(/agen(?:te|t)\s+([A-ZÀ-Ú][\wÀ-ú]+)/)?.[1] ??
      'Nina'
    const role = request.match(/\b(?:de|para|for|as)\s+([\wÀ-ú ]{3,30})$/i)?.[1]?.trim() ?? 'Support'
    return {
      passos: ['Checked how the team is doing (ver_time)', 'Put the proposal together'],
      conclui: () => {
        const pr: Proposal = {
          id: newId('pr'),
          workspaceId: ws.id,
          agenteId: a.id,
          execucaoId: e.id,
          conversaId: e.conversaId,
          titulo: `Criar ${name} (${role})`,
          porque: `Nobody handles ${role.toLowerCase()} today. ${name} starts in automatic mode.`,
          itens: [
            {
              tipo: 'criar_agente',
              dados: {
                nome: name,
                funcao: role,
                cor: 'turquoise',
                instrucoes: `You are ${name}, on ${role.toLowerCase()}. Reply briefly and solve on your own what you can; anything involving money, hand over to a person.`,
                autonomia: { modo: 'automatico' },
              },
            },
            {
              tipo: 'alterar_agente',
              agenteId: a.id,
              dados: {
                instrucoes:
                  `${a.instrucoes}\n\n${name} handles ${role.toLowerCase()}: send those requests to ${name}.`.trim(),
              },
            },
          ],
          estado: 'open',
          decididaPor: null,
          decididaEm: null,
          erro: null,
          criadoEm: now(),
        }
        demoProposals.unshift(pr)
        notify({ tipo: 'proposta', proposta: pr })
        return {
          texto: `I put together a proposal: create ${name} for ${role.toLowerCase()} and tell me to send those requests to ${name}. Nothing changes until you apply it.`,
          partes: [{ tipo: 'proposal', propostaId: pr.id }],
        }
      },
    }
  }

  const skill = request.match(/^(?:Habilidade|Skill) \/([a-z0-9-]+)/)?.[1]
  if (
    skill === 'o-que-ha-de-novo' ||
    /o que h[aá] de novo|novidades|como est[aã]o as coisas|what'?s new|what is new|how are things|updates/.test(
      low,
    )
  ) {
    return {
      passos: skill
        ? [`Followed /${skill}`, 'Read what the team did in the last 24 hours']
        : ['Read what the team did in the last 24 hours'],
      conclui: () => ({ texto: news(a) }),
    }
  }

  if (
    /\b(documente|registre|coloque|escreva|anote|atualize|document|record|put|write|note|update)\b.*\b(wiki|c[ée]rebro|brain)\b/.test(
      low,
    )
  ) {
    if (access('wiki') !== 'escrever') return without('wiki', 'the brain (editing)')
    const subject =
      request
        .replace(
          /^.*?\b(documente|registre|coloque|escreva|anote|atualize|document|record|put|write|note|update)( n[oa] (wiki|c[ée]rebro)| (?:in|on|to) (?:the )?(?:wiki|brain))?( que| sobre| o| a| that| about| the)?\s*/i,
          '',
        )
        .replace(/\s*(n[oa]|d[oa]|in|on|to|of|from)( the)? (wiki|c[ée]rebro|brain).*$/i, '')
        .replace(/[.!]+$/, '') || 'Team notes'
    const title = subject.charAt(0).toUpperCase() + subject.slice(1, 60)
    return {
      passos: [`Search "${title}" in the brain`, `Record "${title}" as a lesson`],
      conclui: () => {
        const existing = pages.find((p) => p.slug === slugName(title))
        const body = `## What happened\n\n${request}\n\n## Cause\n\n## What changed\n\nRecorded by ${a.nome} on ${new Date().toLocaleDateString('en-US')}. See [[how-the-team-works]].`
        const p = existing
          ? Object.assign(existing, {
              corpo: body,
              editorTipo: 'agent' as const,
              editorId: a.id,
              atualizadoEm: now(),
              revisadaEm: now(),
            })
          : createPage(title, body, { tipo: 'agent', id: a.id }, { tipo: 'licao', resumo: title })
        sortPages()
        notify({ tipo: 'pagina', pagina: p })
        register('wiki.escrita', `${a.nome} wrote ${p.titulo} in the wiki`, { tipo: 'agent', id: a.id })
        return {
          texto: existing
            ? `I updated **${p.titulo}** in the brain. The whole team (and the other agents) can already see it.`
            : `I recorded **${p.titulo}** in the brain, as a lesson learned. The whole team (and the other agents) can already see it.`,
          partes: [{ tipo: 'page', paginaId: p.id, titulo: p.titulo, nova: !existing }],
        }
      },
    }
  }

  if (
    /\b(wiki|c[ée]rebro|brain)\b/.test(low) ||
    /\b(deploy|guia de estilo|style guide|clientes?|customers?|clients?)\b.*\?/.test(low)
  ) {
    if (access('wiki') === 'nenhum') return without('wiki', 'the brain')
    const term = (
      request.match(/(?:sobre|about) ([^?.!]+)/i)?.[1] ??
      request.match(/\b(deploy|estilo|style|clientes?|customers?|clients?)\b/i)?.[1] ??
      ''
    )
      .trim()
      .toLowerCase()
    const found = term
      ? pages
          .filter((p) => p.estado === 'active')
          .map((p) => ({ p, n: scoreNote(p, term) }))
          .filter((x) => x.n > 0)
          .sort((x, y) => y.n - x.n)
          .map((x) => x.p)
      : pages
    const p = found[0]
    return {
      passos: [
        term ? `Search "${term}" in the brain` : 'Read the brain index',
        ...(p ? [`Read ${p.slug}`] : []),
      ],
      conclui: () => ({
        texto: p
          ? `According to **${p.titulo}**, in the team brain:\n\n${p.corpo
              .split('\n')
              .filter((l) => /^(\s*[-*]|\s*\d+\.)\s/.test(l))
              .slice(0, 5)
              .join('\n')}\n\nWant me to update anything in it?`
          : 'I did not find anything about this in the brain. Want me to record it?',
      }),
    }
  }

  if (
    /\b(lembre que|lembra que|guarde que|memorize|anote que|prefiro|sempre que|remember that|keep in mind|note that|i prefer|whenever)\b/i.test(
      low,
    )
  ) {
    if (access('memoria') === 'nenhum') return without('memoria', 'memory')
    const fact = request
      .replace(
        /^.*?\b(lembre que|lembra que|guarde que|memorize( que)?|anote que|remember that|keep in mind( that)?|note that)\s*/i,
        '',
      )
      .replace(/[.!]+$/, '')
    return {
      passos: ['Save to memory'],
      conclui: () => {
        const m = createMemory(a, fact.charAt(0).toUpperCase() + fact.slice(1), 'agent')
        notify({ tipo: 'memoria', memoria: m })
        return {
          texto: 'Noted. I will remember this in future conversations.',
          partes: [{ tipo: 'memory', memoriaId: m.id, texto: m.texto }],
        }
      },
    }
  }

  if (
    /salv[ae] (isso |isto )?como habilidade|vira(r)? (uma )?habilidade|save (this |that |it )?as (a )?skill|turn (this |that |it )?into (a )?skill/.test(
      low,
    )
  ) {
    if (access('memoria') !== 'escrever') return without('memoria', 'memory')
    const name = skillName(request.match(/\/([a-z0-9-]+)/i)?.[1] ?? `way-of-${a.nome}`)
    return {
      passos: [`Save the skill /${name}`],
      conclui: () => {
        const previous = messages
          .filter((m) => m.conversaId === e.conversaId && m.autorTipo === 'person' && m.texto !== e.pedido)
          .at(-1)
        const h = createSkill({
          nome: name,
          titulo: name.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()),
          descricao: `Taught to ${a.nome}`,
          instrucao: previous?.texto ?? request,
        })
        notify({ tipo: 'habilidade', habilidade: h })
        return {
          texto: `Done: I saved it as **/${h.nome}**. Call it with /${h.nome} in any conversation or use it in a routine.`,
        }
      },
    }
  }

  const gh = /\b(github|issues?|pull request|pr|commits?)\b/.test(low)
    ? appConnection(a, 'github')
    : undefined
  if (gh) {
    const create = /\b(crie|criar|abra|abrir|nova|create|open|new|file)\b/.test(low)
    if (create) {
      const title =
        summaryOf(
          request.replace(
            /^.*?(issue|tarefa|task)( no github| on github)?( para| sobre| for| about)?:?\s*/i,
            '',
          ),
        ) || 'New issue'
      return {
        passos: [`${gh.nome}: Search issues`],
        textoAntes: `I will open an issue on ${gh.nome}. Since it creates something there, I need your OK.`,
        aprova: {
          ferramenta: `${gh.slug}__create_issue`,
          titulo: `${gh.nome}: Create issue`,
          resumo: `repo: broto-chat/broto.chat\ntitle: ${title}`,
          risco: 'medium',
          argumentos: { repo: 'broto-chat/broto.chat', title: title },
        },
        conclui: () => ({
          texto: `I opened issue **#58 ${title}** in broto-chat/broto.chat and tagged it with the \`beta\` label.`,
        }),
      }
    }
    return {
      passos: [`${gh.nome}: Search issues`, `${gh.nome}: Read pull request`],
      conclui: () => ({
        texto:
          'In **broto-chat/broto.chat** right now:\n\n- **#57** Composer disappears behind the keyboard on iPhone · closed yesterday by PR #61\n- **#55** Drag and drop on the board · PR #63 open, tests passing\n- **#52** Email invites · no owner\n\nPR #63 is ready for review. Want me to comment on it?',
      }),
    }
  }

  const sl = /\bslack\b/.test(low) ? appConnection(a, 'slack') : undefined
  if (sl) {
    if (/\b(mande|mandar|poste|postar|avise|avisar|escreva|send|post|notify|write)\b/.test(low)) {
      const text = request.replace(/^.*?(slack)[^:]*:?\s*/i, '').slice(0, 200) || 'Team update'
      return {
        passos: [`${sl.nome}: Read channel`],
        textoAntes: `I will send it in #product on ${sl.nome}. Since it goes out on behalf of the team, I need your OK.`,
        aprova: {
          ferramenta: `${sl.slug}__slack_send_message`,
          titulo: `${sl.nome}: Send message`,
          resumo: `channel: #product\n${text}`,
          risco: 'medium',
          argumentos: { channel: '#product', text: text },
        },
        conclui: () => ({ texto: 'I sent it in #product on Slack. Two people already reacted with 👍.' }),
      }
    }
    return {
      passos: [`${sl.nome}: Search messages`, `${sl.nome}: Read thread`],
      conclui: () => ({
        texto:
          "On Slack, since yesterday:\n\n- **#product**: Marina approved the new colors; the app icon is still missing\n- **#support**: 3 customers asked for a beta invite\n- **Caio's DM**: still no answer about the contract",
      }),
    }
  }

  const notionConnection = /\bnotion\b/.test(low) ? appConnection(a, 'notion') : undefined
  if (notionConnection) {
    return {
      passos: [`${notionConnection.nome}: Search Notion`, `${notionConnection.nome}: Read page`],
      conclui: () => ({
        texto:
          'I found the page **Beta roadmap** in Notion (edited yesterday by Marina). The three milestones: approvals on the phone, email invites and app connections. Want me to update the status there?',
      }),
    }
  }

  if (skill === 'ata' || skill === 'plano-da-semana') {
    const title = skill === 'ata' ? 'Meeting minutes' : 'Weekly plan'
    const path = `${skill}.md`
    const content =
      skill === 'ata'
        ? `# Meeting minutes\n\n${a.nome} · ${new Date().toLocaleDateString('en-US')}\n\n## Decisions\n\n- Beta closes on Friday\n- Gold only for "needs you"\n\n## Owners\n\n| Who | What | By |\n|---|---|---|\n| Teo | Drag and drop | Thursday |\n| Bia | Phone test | Friday |\n\n## Open items\n\n- Email invites\n`
        : documento(title, 'Organize the week', a)
    return {
      passos: [`Followed /${skill}`, 'Read the tasks and conversations', `Wrote ${path}`],
      conclui: (ex) => {
        const en = createDelivery(a, path, title, content, ex.id)
        return {
          texto: `Done, following /${skill}.`,
          partes: [
            {
              tipo: 'delivery',
              entregaId: en.id,
              titulo: en.titulo,
              formato: 'md',
              resumo: 'Ready to review.',
            },
          ],
        }
      },
    }
  }

  if (skill) {
    const h = skills.find((x) => x.nome === skill)
    return {
      passos: [
        `Followed /${skill}`,
        ...(h?.instrucao
          .split('\n')
          .filter(Boolean)
          .slice(0, 3)
          .map((l) => l.replace(/^\d+\.\s*/, '')) ?? []),
      ],
      conclui: () => ({
        texto: `I followed **${h?.titulo ?? skill}** step by step. ${h?.descricao ? `${h.descricao}.` : ''}\n\n_In the demo the result is illustrative; with an AI provider connected, the agent does it for real._`,
      }),
    }
  }

  if (
    /\b(rode|roda|rodar|execute|executar|comando|instale|instalar|deploy|build|testes?|run|command|install|tests?)\b/.test(
      low,
    )
  ) {
    if (access('comandos') === 'nenhum') return without('comandos', 'the terminal')
    const command =
      request.match(/`([^`]+)`/)?.[1] ??
      (/\b(testes?|tests?)\b/.test(low)
        ? 'bun test'
        : /deploy/.test(low)
          ? 'bun run deploy'
          : 'bun run build')
    return {
      passos: ['Opened the project folder', `Prepared the command ${command}`],
      textoAntes: `I will run \`${command}\` on my computer. Since it runs programs, I need your OK.`,
      aprova: {
        ferramenta: 'rodar_comando',
        titulo: `Run ${command}`,
        resumo: `${command}\n(in the agent folder)`,
        risco: 'high',
        argumentos: { comando: command },
      },
      conclui: () => ({
        texto: /test/.test(command)
          ? `I ran \`${command}\`. Everything passed:\n\n\`\`\`\n 36 pass\n 0 fail\n 102 expect() calls\nRan 36 tests across 5 files. [612ms]\n\`\`\``
          : `I ran \`${command}\` with no errors:\n\n\`\`\`\n$ ${command}\nvite v7.2.6 building for production...\n✓ 214 modules transformed.\ndist/index.html   0.62 kB\ndist/assets/index.js  241.18 kB │ gzip: 74.02 kB\n✓ built in 1.84s\n\`\`\``,
      }),
    }
  }

  if (
    /\b(relat[oó]rio|documento|escreva|escrever|resumo|plano|proposta|ata|briefing|roteiro|arquivo|report|document|write|summary|plan|proposal|minutes|script|file)\b/.test(
      low,
    )
  ) {
    if (access('arquivos') !== 'escrever') return without('arquivos', 'file writing')
    const subject =
      summaryOf(request)
        .replace(
          /^((por favor|please),?\s*)?((me|can you|could you)\s+)?(escreva|escrever|escreve|faça|faz|crie|cria|monte|monta|prepare|prepara|mande|manda|write|make|create|prepare|send)\s+(me\s+)?(um|uma|o|a|an|the)?\s*/i,
          '',
        )
        .replace(/[.?!…]+$/, '') || 'document'
    const title = subject.charAt(0).toUpperCase() + subject.slice(1)
    const slug = subject
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40)
    const path = `${slug || 'document'}.md`
    const content = documento(title, request, a)
    return {
      passos: ['Understood the request', 'Gathered context from the conversation and tasks', `Wrote ${path}`],
      aprova: {
        ferramenta: 'escrever_arquivo',
        titulo: `Write ${path}`,
        resumo: `${content.slice(0, 160)}…`,
        risco: 'low' as Risk,
        argumentos: { caminho: path },
      },
      conclui: (ex) => {
        const en = createDelivery(a, path, title, content, ex.id)
        return {
          texto: 'Done. I left the document as a deliverable below; it is also kept on my computer.',
          partes: [
            {
              tipo: 'delivery',
              entregaId: en.id,
              titulo: en.titulo,
              formato: en.formato,
              resumo: 'Summary, what changed and next steps.',
            },
          ],
        }
      },
    }
  }

  if (
    /\b(pesquis\w*|concorrent\w*|mercado|compare|comparar|benchmark|research\w*|competit\w*|market|comparison)\b/.test(
      low,
    )
  ) {
    if (access('web') === 'nenhum') return without('web', 'the internet')
    return {
      passos: [
        'Searched recent sources',
        'Opened nimbo.dev/precos',
        'Opened orbita.dev/docs',
        'Cross-checked what each one offers',
      ],
      conclui: () => ({
        texto:
          'Summary of what I found:\n\n- **Nimbo** charges per seat and per active agent; strong in channels and approvals.\n- **Orbita** runs local first, with a computer per agent; weak at teamwork.\n- **Construct** focuses on scheduled automations; conversation is secondary.\n\nThe open space is combining the three: team chat, local computer and routines. Want me to turn this into a document?',
      }),
    }
  }

  if (/\b(tarefa|task)\b/.test(low)) {
    if (access('tarefas') !== 'escrever') return without('tarefas', 'tasks')
    const title = request.replace(/^.*?(?:tarefa|task)( para| for)?:?\s*/i, '').slice(0, 80) || request
    return {
      passos: ['Created the task on the board'],
      conclui: (ex) => {
        const t = createTask({
          titulo: title.charAt(0).toUpperCase() + title.slice(1),
          agenteId: a.id,
          conversaId: ex.conversaId,
        })
        notify({ tipo: 'tarefa', tarefa: t })
        return { texto: `I created task **#${t.numero}** and kept it with me. It is in Work › Tasks.` }
      },
    }
  }

  if (
    /\b(lembr\w*|retorno|volte|depois|amanh[ãa]|remind\w*|follow up|come back|later|tomorrow)\b/.test(low)
  ) {
    if (access('tarefas') !== 'escrever') return without('tarefas', 'routines')
    const at = /amanh|tomorrow/.test(low)
      ? new Date(new Date().setHours(9, 0, 0, 0) + DAY).getTime()
      : now() + HOUR
    return {
      passos: ['Scheduled a follow-up'],
      conclui: (ex) => {
        const r = createRoutine({
          agenteId: a.id,
          nome: `Follow-up: ${summaryOf(request)}`,
          quando: 'once',
          instrucao: request,
          conversaId: ex.conversaId,
          proximaEm: at,
        })
        notify({ tipo: 'rotina', rotina: r })
        return {
          texto: `Deal. I will be back ${/amanh|tomorrow/.test(low) ? 'tomorrow at 09:00' : `at ${hour(at)}`}.`,
        }
      },
    }
  }

  if (/\b(pasta|arquivos|computador|folder|files|computer)\b/.test(low)) {
    const list = [...disk(a.id).keys()].sort()
    return {
      passos: ['Listed my folder'],
      conclui: () => ({
        texto: list.length
          ? `This is what I have on my computer:\n\n${list.map((l) => `- \`${l}\``).join('\n')}`
          : 'My folder is still empty.',
      }),
    }
  }

  const other = [...request.matchAll(/@([\p{L}\d_-]+)/gu)]
    .map((m) => agentByName(m[1] ?? ''))
    .find((x) => x && x.id !== a.id)
  if (other && access('conversas') === 'escrever') {
    return {
      passos: [`Called ${other.nome}`],
      conclui: () => ({
        texto: `I passed it to ${other.nome} (${other.funcao.toLowerCase() || 'the right person'}). They will reply right here.`,
      }),
    }
  }

  return {
    passos: [],
    conclui: () => ({ texto: freeResponse(a, request) }),
  }
}

function news(a: Agent) {
  const since = now() - DAY
  const name = (id: string) => agent(id)?.nome ?? '?'
  const pend = approvals.filter((x) => x.estado === 'pending')
  const done = runs.filter((x) => x.criadoEm >= since && x.estado === 'ready' && x.agenteId !== a.id)
  const running = runs.filter((x) => x.estado === 'running' && x.agenteId !== a.id)
  const entries = deliveries.filter((x) => x.criadoEm >= since)
  const byAgent = new Map<string, number>()
  for (const x of done) byAgent.set(x.agenteId, (byAgent.get(x.agenteId) ?? 0) + 1)
  const lines: string[] = []
  if (pend.length)
    lines.push(`**Waiting on you:** ${pend.map((x) => `${name(x.agenteId)} (${x.titulo})`).join(', ')}.`)
  if (byAgent.size)
    lines.push(
      `**Done in the last 24 h:** ${[...byAgent].map(([id, n]) => `${name(id)} ${n} ${n === 1 ? 'request' : 'requests'}`).join(', ')}.`,
    )
  if (entries.length)
    lines.push(
      `**Deliverables:** ${entries
        .slice(0, 4)
        .map((x) => x.titulo)
        .join(', ')}.`,
    )
  if (running.length)
    lines.push(`**Now:** ${running.map((x) => `${name(x.agenteId)} on ${x.titulo}`).join(', ')}.`)
  return lines.length
    ? lines.map((l) => `- ${l}`).join('\n')
    : 'All quiet: nobody worked in the last 24 hours.'
}

function freeResponse(a: Agent, request: string) {
  const f = a.funcao.toLowerCase()
  if (
    /^(oi|olá|ola|bom dia|boa tarde|boa noite|e aí|hi|hello|hey|good morning|good afternoon|good evening)\b/i.test(
      request.trim(),
    )
  )
    return `Hi! ${a.nome} here (${f || 'a bit of everything'}). I can write documents, create tasks, schedule follow-ups${a.acessos.comandos !== 'nenhum' ? ', run commands' : ''} and call teammates. What do you need?`
  return `Got it: "${summaryOf(request)}". ${
    f.includes('dev')
      ? 'I can open a task, write a technical plan or run the tests. Where do I start?'
      : f.includes('pesquisa') || f.includes('research')
        ? 'I can research sources and put together a comparison. Want me to start?'
        : f.includes('finan')
          ? "I can put together a report with this week's numbers. Want it?"
          : 'I can turn this into a document, a task or a reminder. Which works best?'
  }\n\n_This is the demo version: the agents follow scripts, with no real AI._`
}

export function documento(title: string, request: string, a: Agent) {
  const data = new Date().toLocaleDateString('en-US')
  return `# ${title}\n\n${a.nome} · ${data}\n\nRequest: ${request}\n\n## Summary\n\nbroto.chat moved forward on the three fronts of the week: the agent engine is stable, the main screens are ready and first use works without any AI key.\n\n## What changed\n\n- Approvals now pause the run and resume from the same point\n- Routines accept cron and one-time follow-ups\n- Deliverables show up as a card in the conversation\n\n## Next steps\n\n- Email invites for the team\n- Connectors (Slack, Gmail)\n- Long-term memory for the agents\n`
}
