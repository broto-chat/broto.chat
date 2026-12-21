import {
  type Acesso,
  type Agente,
  type Execucao,
  GRUPOS_FERRAMENTAS,
  type Proposta,
  pontuaNota,
  type Risco,
} from '@broto/tipos'
import {
  agente,
  agentePorNome,
  conexaoDoApp,
  criaEntrega,
  criaHabilidade,
  criaMemoria,
  criaPagina,
  criaRotina,
  criaTarefa,
  disco,
  nomeDeHabilidade,
  nomeDeSlug,
  ordenaPaginas,
  registra,
  resumoDe,
} from './criadores'
import {
  agentes,
  agora,
  aprovacoes,
  avisa,
  DIA,
  entregas,
  execucoes,
  HORA,
  habilidades,
  mensagens,
  novoId,
  paginas,
  pessoas,
  propostasDemo,
  ws,
} from './estado'
import { hora, type Plano } from './execucao'

export function planeja(e: Execucao, a: Agente): Plano {
  const pedido = (
    e.pedido
      .split(/(?:^|\n)(?:Pedido|Request|Tarefa #\d+|Task #\d+|Rotina agendada|Scheduled routine): /)
      .pop() ?? e.pedido
  ).trim()
  const baixo = pedido.toLowerCase()
  const acesso = (g: string): Acesso => a.acessos[g] ?? 'nenhum'
  const pedeA = pedido.match(
    /^(?:@\w+\s+)?(?:(?:peça|pede|pedir|pergunte|pergunta)\s+(?:ao|à|a|para o|para a)|(?:ask|tell))\s+([A-ZÀ-Ú][\wÀ-ú]+)\s+(?:para |que |se |to |that |if )?(.+)$/is,
  )
  const alvoPedido = pedeA?.[1] ? agentes.find((x) => x.nome.toLowerCase() === pedeA[1]?.toLowerCase()) : null
  if (pedeA?.[2] && alvoPedido && alvoPedido.id !== a.id && acesso('conversas') !== 'nenhum')
    return {
      passos: [`Understood, this is for ${alvoPedido.nome}`],
      delega: { para: alvoPedido, pedido: pedeA[2].trim() },
      conclui: () => ({ texto: '' }),
    }
  const sem = (grupo: string, nome: string): Plano => ({
    passos: [],
    conclui: () => ({
      texto: `I do not have access to ${nome}. If you want me to do this, enable it in **${a.nome} › Access › ${GRUPOS_FERRAMENTAS.find((g) => g.id === grupo)?.nome}**.`,
    }),
  })

  if (e.rotinaId) {
    return {
      passos: ['Read the routine instructions', 'Gathered what changed since last time', 'Wrote the summary'],
      conclui: () => ({
        texto: `Routine done at ${hora(agora())}.\n\n- 3 tasks moved since yesterday (#2 went to review)\n- 1 approval is still waiting for you\n- No errors in the overnight routines\n\nIf you want the detail on any item, call me in the thread.`,
      }),
    }
  }

  if (
    /\b(entr[ae]|logue|captcha|log ?in|sign ?in)\b.*\b(conta|painel|account|dashboard|panel)\b/.test(baixo)
  ) {
    return {
      passos: ['Opened the dashboard in the browser', 'The site asked to sign in to the account'],
      textoAntes:
        'The dashboard asks to sign in to the company account, and only you can do that. I left the sign-in page open on my screen.',
      aprova: {
        ferramenta: 'pedir_ajuda_na_tela',
        titulo: 'I need you on the screen: Sign in to the company account on the dashboard',
        resumo: '',
        risco: 'baixo',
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
      baixo,
    )
  ) {
    if (acesso('cofre') === 'nenhum') return sem('cofre', 'the vault')
    const login = /\b(senha|login|password)\b/.test(baixo)
    const endereco = pedido.match(/https?:\/\/[^\s)]+/)?.[0]
    const nome = login
      ? endereco
        ? new URL(endereco).host
        : 'Site login'
      : (pedido.match(/\b[A-Z][A-Z0-9_]{2,}\b/)?.[0] ?? 'API_KEY')
    return {
      passos: ['Checked the vault', `Could not find ${nome}`],
      textoAntes: `I do not have ${login ? 'that login' : 'that key'} in the vault. Can you store it for me? It goes straight to the vault; I do not see the value.`,
      aprova: {
        ferramenta: 'cofre_pedir',
        titulo: `Request ${login ? 'the login' : 'the key'} "${nome}"`,
        resumo: '',
        risco: 'medio',
        argumentos: {
          tipo: login ? 'login' : 'chave',
          nome,
          ...(endereco ? { site: endereco } : {}),
          motivo: 'to do what you asked',
        },
      },
      conclui: () => ({
        texto: `Thanks! ${nome} is in the vault and I can already use it ${login ? 'to sign in to the site, typing on my screen' : 'in my commands'}, without seeing the value.`,
      }),
    }
  }

  if (a.id === ws.ajustes.principalId && /\b(convid|cargo|acesso|invit|role|access)/.test(baixo)) {
    const email = pedido.match(/[\w.+-]+@[\w-]+\.[\w.]+/)?.[0] ?? 'marina@broto.chat'
    const julia = pessoas.find((x) => x.id === 'p-julia')
    return {
      passos: ['Checked who can do what (ver_acessos)', 'Put the proposal together'],
      conclui: () => {
        const pr: Proposta = {
          id: novoId('pr'),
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
            { tipo: 'convidar_pessoa', dados: { email, cargo: 'membro' } },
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
          estado: 'aberta',
          decididaPor: null,
          decididaEm: null,
          erro: null,
          criadoEm: agora(),
        }
        propostasDemo.unshift(pr)
        avisa({ tipo: 'proposta', proposta: pr })
        return {
          texto:
            'I put together a proposal: a Finance role, the invitation and more access for Júseiva. Nothing changes until you apply it, and everything stays in the history so you can undo it.',
          partes: [{ tipo: 'proposta', propostaId: pr.id }],
        }
      },
    }
  }

  if (
    a.id === ws.ajustes.principalId &&
    /\b(crie|cria|criar|monte|contrate|create|make|hire|build|set up)\b.*\bagen(?:te|t)/.test(baixo)
  ) {
    const nome =
      pedido.match(/(?:chamad[oa]|called|named)\s+([A-ZÀ-Ú][\wÀ-ú]+)/)?.[1] ??
      pedido.match(/agen(?:te|t)\s+([A-ZÀ-Ú][\wÀ-ú]+)/)?.[1] ??
      'Nina'
    const funcao = pedido.match(/\b(?:de|para|for|as)\s+([\wÀ-ú ]{3,30})$/i)?.[1]?.trim() ?? 'Support'
    return {
      passos: ['Checked how the team is doing (ver_time)', 'Put the proposal together'],
      conclui: () => {
        const pr: Proposta = {
          id: novoId('pr'),
          workspaceId: ws.id,
          agenteId: a.id,
          execucaoId: e.id,
          conversaId: e.conversaId,
          titulo: `Criar ${nome} (${funcao})`,
          porque: `Nobody handles ${funcao.toLowerCase()} today. ${nome} starts in automatic mode.`,
          itens: [
            {
              tipo: 'criar_agente',
              dados: {
                nome,
                funcao,
                cor: 'turquoise',
                instrucoes: `You are ${nome}, on ${funcao.toLowerCase()}. Reply briefly and solve on your own what you can; anything involving money, hand over to a person.`,
                autonomia: { modo: 'automatico' },
              },
            },
            {
              tipo: 'alterar_agente',
              agenteId: a.id,
              dados: {
                instrucoes:
                  `${a.instrucoes}\n\n${nome} handles ${funcao.toLowerCase()}: send those requests to ${nome}.`.trim(),
              },
            },
          ],
          estado: 'aberta',
          decididaPor: null,
          decididaEm: null,
          erro: null,
          criadoEm: agora(),
        }
        propostasDemo.unshift(pr)
        avisa({ tipo: 'proposta', proposta: pr })
        return {
          texto: `I put together a proposal: create ${nome} for ${funcao.toLowerCase()} and tell me to send those requests to ${nome}. Nothing changes until you apply it.`,
          partes: [{ tipo: 'proposta', propostaId: pr.id }],
        }
      },
    }
  }

  const skill = pedido.match(/^(?:Habilidade|Skill) \/([a-z0-9-]+)/)?.[1]
  if (
    skill === 'o-que-ha-de-novo' ||
    /o que h[aá] de novo|novidades|como est[aã]o as coisas|what'?s new|what is new|how are things|updates/.test(
      baixo,
    )
  ) {
    return {
      passos: skill
        ? [`Followed /${skill}`, 'Read what the team did in the last 24 hours']
        : ['Read what the team did in the last 24 hours'],
      conclui: () => ({ texto: novidades(a) }),
    }
  }

  if (
    /\b(documente|registre|coloque|escreva|anote|atualize|document|record|put|write|note|update)\b.*\b(wiki|c[ée]rebro|brain)\b/.test(
      baixo,
    )
  ) {
    if (acesso('wiki') !== 'escrever') return sem('wiki', 'the brain (editing)')
    const assunto =
      pedido
        .replace(
          /^.*?\b(documente|registre|coloque|escreva|anote|atualize|document|record|put|write|note|update)( n[oa] (wiki|c[ée]rebro)| (?:in|on|to) (?:the )?(?:wiki|brain))?( que| sobre| o| a| that| about| the)?\s*/i,
          '',
        )
        .replace(/\s*(n[oa]|d[oa]|in|on|to|of|from)( the)? (wiki|c[ée]rebro|brain).*$/i, '')
        .replace(/[.!]+$/, '') || 'Team notes'
    const titulo = assunto.charAt(0).toUpperCase() + assunto.slice(1, 60)
    return {
      passos: [`Search "${titulo}" in the brain`, `Record "${titulo}" as a lesson`],
      conclui: () => {
        const existe = paginas.find((p) => p.slug === nomeDeSlug(titulo))
        const corpo = `## What happened\n\n${pedido}\n\n## Cause\n\n## What changed\n\nRecorded by ${a.nome} on ${new Date().toLocaleDateString('en-US')}. See [[how-the-team-works]].`
        const p = existe
          ? Object.assign(existe, {
              corpo,
              editorTipo: 'agente' as const,
              editorId: a.id,
              atualizadoEm: agora(),
              revisadaEm: agora(),
            })
          : criaPagina(titulo, corpo, { tipo: 'agente', id: a.id }, { tipo: 'licao', resumo: titulo })
        ordenaPaginas()
        avisa({ tipo: 'pagina', pagina: p })
        registra('wiki.escrita', `${a.nome} wrote ${p.titulo} in the wiki`, { tipo: 'agente', id: a.id })
        return {
          texto: existe
            ? `I updated **${p.titulo}** in the brain. The whole team (and the other agents) can already see it.`
            : `I recorded **${p.titulo}** in the brain, as a lesson learned. The whole team (and the other agents) can already see it.`,
          partes: [{ tipo: 'pagina', paginaId: p.id, titulo: p.titulo, nova: !existe }],
        }
      },
    }
  }

  if (
    /\b(wiki|c[ée]rebro|brain)\b/.test(baixo) ||
    /\b(deploy|guia de estilo|style guide|clientes?|customers?|clients?)\b.*\?/.test(baixo)
  ) {
    if (acesso('wiki') === 'nenhum') return sem('wiki', 'the brain')
    const termo = (
      pedido.match(/(?:sobre|about) ([^?.!]+)/i)?.[1] ??
      pedido.match(/\b(deploy|estilo|style|clientes?|customers?|clients?)\b/i)?.[1] ??
      ''
    )
      .trim()
      .toLowerCase()
    const achadas = termo
      ? paginas
          .filter((p) => p.estado === 'ativa')
          .map((p) => ({ p, n: pontuaNota(p, termo) }))
          .filter((x) => x.n > 0)
          .sort((x, y) => y.n - x.n)
          .map((x) => x.p)
      : paginas
    const p = achadas[0]
    return {
      passos: [
        termo ? `Search "${termo}" in the brain` : 'Read the brain index',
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
      baixo,
    )
  ) {
    if (acesso('memoria') === 'nenhum') return sem('memoria', 'memory')
    const fato = pedido
      .replace(
        /^.*?\b(lembre que|lembra que|guarde que|memorize( que)?|anote que|remember that|keep in mind( that)?|note that)\s*/i,
        '',
      )
      .replace(/[.!]+$/, '')
    return {
      passos: ['Save to memory'],
      conclui: () => {
        const m = criaMemoria(a, fato.charAt(0).toUpperCase() + fato.slice(1), 'agente')
        avisa({ tipo: 'memoria', memoria: m })
        return {
          texto: 'Noted. I will remember this in future conversations.',
          partes: [{ tipo: 'memoria', memoriaId: m.id, texto: m.texto }],
        }
      },
    }
  }

  if (
    /salv[ae] (isso |isto )?como habilidade|vira(r)? (uma )?habilidade|save (this |that |it )?as (a )?skill|turn (this |that |it )?into (a )?skill/.test(
      baixo,
    )
  ) {
    if (acesso('memoria') !== 'escrever') return sem('memoria', 'memory')
    const nome = nomeDeHabilidade(pedido.match(/\/([a-z0-9-]+)/i)?.[1] ?? `way-of-${a.nome}`)
    return {
      passos: [`Save the skill /${nome}`],
      conclui: () => {
        const anterior = mensagens
          .filter((m) => m.conversaId === e.conversaId && m.autorTipo === 'pessoa' && m.texto !== e.pedido)
          .at(-1)
        const h = criaHabilidade({
          nome,
          titulo: nome.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()),
          descricao: `Taught to ${a.nome}`,
          instrucao: anterior?.texto ?? pedido,
        })
        avisa({ tipo: 'habilidade', habilidade: h })
        return {
          texto: `Done: I saved it as **/${h.nome}**. Call it with /${h.nome} in any conversation or use it in a routine.`,
        }
      },
    }
  }

  const gh = /\b(github|issues?|pull request|pr|commits?)\b/.test(baixo)
    ? conexaoDoApp(a, 'github')
    : undefined
  if (gh) {
    const criar = /\b(crie|criar|abra|abrir|nova|create|open|new|file)\b/.test(baixo)
    if (criar) {
      const titulo =
        resumoDe(
          pedido.replace(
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
          resumo: `repo: broto-chat/broto-chat\ntitle: ${titulo}`,
          risco: 'medio',
          argumentos: { repo: 'broto-chat/broto-chat', title: titulo },
        },
        conclui: () => ({
          texto: `I opened issue **#58 ${titulo}** in broto-chat/broto-chat and tagged it with the \`beta\` label.`,
        }),
      }
    }
    return {
      passos: [`${gh.nome}: Search issues`, `${gh.nome}: Read pull request`],
      conclui: () => ({
        texto:
          'In **broto-chat/broto-chat** right now:\n\n- **#57** Composer disappears behind the keyboard on iPhone · closed yesterday by PR #61\n- **#55** Drag and drop on the board · PR #63 open, tests passing\n- **#52** Email invites · no owner\n\nPR #63 is ready for review. Want me to comment on it?',
      }),
    }
  }

  const sl = /\bslack\b/.test(baixo) ? conexaoDoApp(a, 'slack') : undefined
  if (sl) {
    if (/\b(mande|mandar|poste|postar|avise|avisar|escreva|send|post|notify|write)\b/.test(baixo)) {
      const texto = pedido.replace(/^.*?(slack)[^:]*:?\s*/i, '').slice(0, 200) || 'Team update'
      return {
        passos: [`${sl.nome}: Read channel`],
        textoAntes: `I will send it in #product on ${sl.nome}. Since it goes out on behalf of the team, I need your OK.`,
        aprova: {
          ferramenta: `${sl.slug}__slack_send_message`,
          titulo: `${sl.nome}: Send message`,
          resumo: `channel: #product\n${texto}`,
          risco: 'medio',
          argumentos: { channel: '#product', text: texto },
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

  const no = /\bnotion\b/.test(baixo) ? conexaoDoApp(a, 'notion') : undefined
  if (no) {
    return {
      passos: [`${no.nome}: Search Notion`, `${no.nome}: Read page`],
      conclui: () => ({
        texto:
          'I found the page **Beta roadmap** in Notion (edited yesterday by Marina). The three milestones: approvals on the phone, email invites and app connections. Want me to update the status there?',
      }),
    }
  }

  if (skill === 'ata' || skill === 'plano-da-semana') {
    const titulo = skill === 'ata' ? 'Meeting minutes' : 'Weekly plan'
    const caminho = `${skill}.md`
    const conteudo =
      skill === 'ata'
        ? `# Meeting minutes\n\n${a.nome} · ${new Date().toLocaleDateString('en-US')}\n\n## Decisions\n\n- Beta closes on Friday\n- Gold only for "needs you"\n\n## Owners\n\n| Who | What | By |\n|---|---|---|\n| Teo | Drag and drop | Thursday |\n| Bia | Phone test | Friday |\n\n## Open items\n\n- Email invites\n`
        : documento(titulo, 'Organize the week', a)
    return {
      passos: [`Followed /${skill}`, 'Read the tasks and conversations', `Wrote ${caminho}`],
      conclui: (ex) => {
        const en = criaEntrega(a, caminho, titulo, conteudo, ex.id)
        return {
          texto: `Done, following /${skill}.`,
          partes: [
            {
              tipo: 'entrega',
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
    const h = habilidades.find((x) => x.nome === skill)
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
      baixo,
    )
  ) {
    if (acesso('comandos') === 'nenhum') return sem('comandos', 'the terminal')
    const comando =
      pedido.match(/`([^`]+)`/)?.[1] ??
      (/\b(testes?|tests?)\b/.test(baixo)
        ? 'bun test'
        : /deploy/.test(baixo)
          ? 'bun run deploy'
          : 'bun run build')
    return {
      passos: ['Opened the project folder', `Prepared the command ${comando}`],
      textoAntes: `I will run \`${comando}\` on my computer. Since it runs programs, I need your OK.`,
      aprova: {
        ferramenta: 'rodar_comando',
        titulo: `Run ${comando}`,
        resumo: `${comando}\n(in the agent folder)`,
        risco: 'alto',
        argumentos: { comando },
      },
      conclui: () => ({
        texto: /test/.test(comando)
          ? `I ran \`${comando}\`. Everything passed:\n\n\`\`\`\n 36 pass\n 0 fail\n 102 expect() calls\nRan 36 tests across 5 files. [612ms]\n\`\`\``
          : `I ran \`${comando}\` with no errors:\n\n\`\`\`\n$ ${comando}\nvite v7.2.6 building for production...\n✓ 214 modules transformed.\ndist/index.html   0.62 kB\ndist/assets/index.js  241.18 kB │ gzip: 74.02 kB\n✓ built in 1.84s\n\`\`\``,
      }),
    }
  }

  if (
    /\b(relat[oó]rio|documento|escreva|escrever|resumo|plano|proposta|ata|briefing|roteiro|arquivo|report|document|write|summary|plan|proposal|minutes|script|file)\b/.test(
      baixo,
    )
  ) {
    if (acesso('arquivos') !== 'escrever') return sem('arquivos', 'file writing')
    const assunto =
      resumoDe(pedido)
        .replace(
          /^((por favor|please),?\s*)?((me|can you|could you)\s+)?(escreva|escrever|escreve|faça|faz|crie|cria|monte|monta|prepare|prepara|mande|manda|write|make|create|prepare|send)\s+(me\s+)?(um|uma|o|a|an|the)?\s*/i,
          '',
        )
        .replace(/[.?!…]+$/, '') || 'document'
    const titulo = assunto.charAt(0).toUpperCase() + assunto.slice(1)
    const slug = assunto
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40)
    const caminho = `${slug || 'document'}.md`
    const conteudo = documento(titulo, pedido, a)
    return {
      passos: [
        'Understood the request',
        'Gathered context from the conversation and tasks',
        `Wrote ${caminho}`,
      ],
      aprova: {
        ferramenta: 'escrever_arquivo',
        titulo: `Write ${caminho}`,
        resumo: `${conteudo.slice(0, 160)}…`,
        risco: 'baixo' as Risco,
        argumentos: { caminho },
      },
      conclui: (ex) => {
        const en = criaEntrega(a, caminho, titulo, conteudo, ex.id)
        return {
          texto: 'Done. I left the document as a deliverable below; it is also kept on my computer.',
          partes: [
            {
              tipo: 'entrega',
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
      baixo,
    )
  ) {
    if (acesso('web') === 'nenhum') return sem('web', 'the internet')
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

  if (/\b(tarefa|task)\b/.test(baixo)) {
    if (acesso('tarefas') !== 'escrever') return sem('tarefas', 'tasks')
    const titulo = pedido.replace(/^.*?(?:tarefa|task)( para| for)?:?\s*/i, '').slice(0, 80) || pedido
    return {
      passos: ['Created the task on the board'],
      conclui: (ex) => {
        const t = criaTarefa({
          titulo: titulo.charAt(0).toUpperCase() + titulo.slice(1),
          agenteId: a.id,
          conversaId: ex.conversaId,
        })
        avisa({ tipo: 'tarefa', tarefa: t })
        return { texto: `I created task **#${t.numero}** and kept it with me. It is in Work › Tasks.` }
      },
    }
  }

  if (
    /\b(lembr\w*|retorno|volte|depois|amanh[ãa]|remind\w*|follow up|come back|later|tomorrow)\b/.test(baixo)
  ) {
    if (acesso('tarefas') !== 'escrever') return sem('tarefas', 'routines')
    const em = /amanh|tomorrow/.test(baixo)
      ? new Date(new Date().setHours(9, 0, 0, 0) + DIA).getTime()
      : agora() + HORA
    return {
      passos: ['Scheduled a follow-up'],
      conclui: (ex) => {
        const r = criaRotina({
          agenteId: a.id,
          nome: `Follow-up: ${resumoDe(pedido)}`,
          quando: 'uma vez',
          instrucao: pedido,
          conversaId: ex.conversaId,
          proximaEm: em,
        })
        avisa({ tipo: 'rotina', rotina: r })
        return {
          texto: `Deal. I will be back ${/amanh|tomorrow/.test(baixo) ? 'tomorrow at 09:00' : `at ${hora(em)}`}.`,
        }
      },
    }
  }

  if (/\b(pasta|arquivos|computador|folder|files|computer)\b/.test(baixo)) {
    const lista = [...disco(a.id).keys()].sort()
    return {
      passos: ['Listed my folder'],
      conclui: () => ({
        texto: lista.length
          ? `This is what I have on my computer:\n\n${lista.map((l) => `- \`${l}\``).join('\n')}`
          : 'My folder is still empty.',
      }),
    }
  }

  const outro = [...pedido.matchAll(/@([\p{L}\d_-]+)/gu)]
    .map((m) => agentePorNome(m[1] ?? ''))
    .find((x) => x && x.id !== a.id)
  if (outro && acesso('conversas') === 'escrever') {
    return {
      passos: [`Called ${outro.nome}`],
      conclui: () => ({
        texto: `I passed it to ${outro.nome} (${outro.funcao.toLowerCase() || 'the right person'}). They will reply right here.`,
      }),
    }
  }

  return {
    passos: [],
    conclui: () => ({ texto: respostaLivre(a, pedido) }),
  }
}

function novidades(a: Agente) {
  const desde = agora() - DIA
  const nome = (id: string) => agente(id)?.nome ?? '?'
  const pend = aprovacoes.filter((x) => x.estado === 'pendente')
  const feitas = execucoes.filter((x) => x.criadoEm >= desde && x.estado === 'pronta' && x.agenteId !== a.id)
  const rodando = execucoes.filter((x) => x.estado === 'rodando' && x.agenteId !== a.id)
  const ents = entregas.filter((x) => x.criadoEm >= desde)
  const porAgente = new Map<string, number>()
  for (const x of feitas) porAgente.set(x.agenteId, (porAgente.get(x.agenteId) ?? 0) + 1)
  const linhas: string[] = []
  if (pend.length)
    linhas.push(`**Waiting on you:** ${pend.map((x) => `${nome(x.agenteId)} (${x.titulo})`).join(', ')}.`)
  if (porAgente.size)
    linhas.push(
      `**Done in the last 24 h:** ${[...porAgente].map(([id, n]) => `${nome(id)} ${n} ${n === 1 ? 'request' : 'requests'}`).join(', ')}.`,
    )
  if (ents.length)
    linhas.push(
      `**Deliverables:** ${ents
        .slice(0, 4)
        .map((x) => x.titulo)
        .join(', ')}.`,
    )
  if (rodando.length)
    linhas.push(`**Now:** ${rodando.map((x) => `${nome(x.agenteId)} on ${x.titulo}`).join(', ')}.`)
  return linhas.length
    ? linhas.map((l) => `- ${l}`).join('\n')
    : 'All quiet: nobody worked in the last 24 hours.'
}

function respostaLivre(a: Agente, pedido: string) {
  const f = a.funcao.toLowerCase()
  if (
    /^(oi|olá|ola|bom dia|boa tarde|boa noite|e aí|hi|hello|hey|good morning|good afternoon|good evening)\b/i.test(
      pedido.trim(),
    )
  )
    return `Hi! ${a.nome} here (${f || 'a bit of everything'}). I can write documents, create tasks, schedule follow-ups${a.acessos.comandos !== 'nenhum' ? ', run commands' : ''} and call teammates. What do you need?`
  return `Got it: "${resumoDe(pedido)}". ${
    f.includes('dev')
      ? 'I can open a task, write a technical plan or run the tests. Where do I start?'
      : f.includes('pesquisa') || f.includes('research')
        ? 'I can research sources and put together a comparison. Want me to start?'
        : f.includes('finan')
          ? "I can put together a report with this week's numbers. Want it?"
          : 'I can turn this into a document, a task or a reminder. Which works best?'
  }\n\n_This is the demo version: the agents follow scripts, with no real AI._`
}

export function documento(titulo: string, pedido: string, a: Agente) {
  const data = new Date().toLocaleDateString('en-US')
  return `# ${titulo}\n\n${a.nome} · ${data}\n\nRequest: ${pedido}\n\n## Summary\n\nbroto.chat moved forward on the three fronts of the week: the agent engine is stable, the main screens are ready and first use works without any AI key.\n\n## What changed\n\n- Approvals now pause the run and resume from the same point\n- Routines accept cron and one-time follow-ups\n- Deliverables show up as a card in the conversation\n\n## Next steps\n\n- Email invites for the team\n- Connectors (Slack, Gmail)\n- Long-term memory for the agents\n`
}
