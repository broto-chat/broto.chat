import {
  type Agente,
  acessoEfetivo,
  caminhoEntregaRecebida,
  caminhoRecebido,
  custo,
  custoParaLimite,
  type Id,
  type Idioma,
  inicioDoMes,
  limiteDe,
  type Maquina,
  type Parte,
  sugereNomes,
  tamanhoLegivel,
  type Workspace,
} from '@broto/tipos'
import { appOficial } from '../apps'
import { provedorComContas } from '../contas'
import { REGRA_ENVELOPE } from '../conteudoDeFora'
import type { OpcoesRede } from '../destinoSeguro'
import { ErroDeConta } from '../erroDeConta'
import type { Provedor } from '../historico'
import type { LinhaConversa } from '../memoria'
import { anthropic } from '../provedores/anthropic'
import { provedorDoCli, textoDoCli } from '../provedores/clis'
import { demo } from '../provedores/demo'
import { openai } from '../provedores/openai'
import { regrasDoTime } from '../regrasDoTime'
import { MotorBase } from './base'
import { agora } from './comum'

const COMO_ESCREVER = [
  'Como escrever: frases curtas e diretas, como uma colega de trabalho. Sem travessão (—): use ponto ou vírgula. Sem negrito em toda linha, sem listas para uma coisa só.',
  'Quando a pessoa já decidiu, faça. Não repita o plano que já mostrou nem peça a mesma confirmação de novo.',
  'Pergunte só o que bloqueia e não tem um padrão razoável: no máximo uma pergunta por mensagem.',
  'Se faltar uma ferramenta ou permissão, diga exatamente qual e o que a pessoa pode fazer. Nunca invente um menu ou um ajuste que você não viu.',
  'Não olhe pastas da pessoa fora da sua sem ela pedir, e não cite projetos que viu de passagem.',
].join('\n')

const IDIOMA_RESPOSTA: Record<Idioma, string> = {
  'pt-BR': 'Responda em português do Brasil.',
  en: 'Answer in English.',
  es: 'Responde en español.',
}

const aptDo = (programas: string[]) =>
  programas.includes('sudo apt')
    ? ' e pacotes do sistema com sudo apt-get install -y'
    : programas.includes('apt (root)')
      ? ' e pacotes do sistema com apt-get install -y'
      : ''

export function comoEOComputador(m: Pick<Maquina, 'tipo' | 'sistema'> | null) {
  const so = m?.sistema?.so ?? ''
  if (m?.sistema?.tela === false)
    return m.sistema.navegador
      ? 'O seu computador não tem área de trabalho, mas tem navegador: ele roda sem janela, só seu, com o seu perfil. navegador_abrir abre a página; navegador_ler, navegador_clicar e navegador_preencher agem por dentro dela; tela_ver mostra a página aberta, e mouse e teclado agem dentro dela. Programa com janela não abre aqui, e pedir_ajuda_na_tela não serve, porque não há tela para a pessoa assumir: o que só ela pode fazer, peça na conversa. Nunca diga que não tem tela ou navegador sem antes tentar navegador_abrir.'
      : 'O seu computador não tem área de trabalho nem navegador: leia páginas com abrir_pagina e trabalhe pelos comandos. Se o trabalho precisar de navegador, peça a quem cuida da máquina para instalar o Google Chrome ou o Chromium nela.'
  if (!so || /^linux/i.test(so))
    return 'Você tem um computador próprio, com tela de 1280×800 e área de trabalho Linux: barra de cima com o menu de aplicativos e as janelas abertas, doca embaixo com navegador, arquivos e terminal. Um programa com janela que você rodar com rodar_comando abre nesta tela.'
  const nome = /^darwin/i.test(so) ? 'macOS' : /^win/i.test(so) ? 'Windows' : 'o sistema dele'
  return `Você usa um computador de verdade (${nome}): tela_ver mostra a tela dele, e mouse e teclado mexem nos apps abertos de quem o emprestou, então confira antes de clicar e não feche o que você não abriu. O navegador_abrir abre um navegador só seu, com o seu perfil, ao lado dos apps da pessoa.`
}

export function oQueAMaquinaTem(m: Pick<Maquina, 'tipo' | 'sistema'> | null) {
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
    `O seu computador é ${so}${programas.length ? ` e já tem ${programas.join(', ')}` : ''}.`,
    m.tipo === 'conectada'
      ? 'É o computador de uma pessoa: instale só o que o trabalho pede, dentro da sua pasta, e pergunte antes de mexer no sistema.'
      : 'Você pode instalar o que o trabalho pedir: dependências do projeto (npm, pnpm, yarn, bun, pip num venv: python3 -m venv .venv), ' +
        `ferramentas globais com npm i -g (ficam na sua pasta)${aptDo(programas)}. ` +
        'Clone e rode projetos na sua pasta, sem pedir licença para isso. Programa que o time todo usa (bun, gh): veja antes em compartilhada/.ferramentas/bin, que está no PATH, e se faltar instale lá uma vez só.',
    'Servidor de desenvolvimento, build ou testes demorados: use processo_iniciar e siga a conversa; você é avisado quando terminar.',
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
    `Seus comandos rodam no servidor do broto, na sua pasta${ja.length ? `, e ele já tem ${ja.join(', ')}` : ''}.${falta.length ? ` Não tem ${falta.join(', ')}.` : ''}`,
    'Falta um programa? Instale sem pedir licença, na sua pasta: npm i -g <pacote> cai em .ferramentas/, e um binário baixado do site oficial vai em .ferramentas/bin (o gh vem de github.com/cli/cli/releases, linux_amd64 ou linux_arm64 conforme uname -m); as duas pastas já estão no PATH. Programa que o time todo usa (bun, gh): veja antes em compartilhada/.ferramentas/bin, que também está no PATH, e se faltar instale lá uma vez só, para ninguém instalar de novo. Dependências do projeto com npm, pnpm, yarn ou bun, e Python num venv (python3 -m venv .venv). Clone e rode projetos na sua pasta.',
    'Servidor de desenvolvimento, build ou testes demorados: use processo_iniciar e siga a conversa; você é avisado quando terminar.',
  ].join(' ')
}

export abstract class MotorContexto extends MotorBase {
  provedor(agente: Agente, aoUsarConta?: (contaId: Id) => void): Provedor {
    if (this.o.provedorDe) return this.o.provedorDe(agente)
    const ws = agente.workspaceId
    switch (agente.provedor) {
      case 'demo':
        return demo()
      case 'anthropic': {
        const antiga = () => {
          const k = this.o.chave(ws, 'ANTHROPIC_API_KEY')
          if (!k) throw new ErroDeConta('sem_conta', 'Anthropic', 'sem ANTHROPIC_API_KEY')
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
          if (!k && ehDaOpenAi(base)) throw new ErroDeConta('sem_conta', 'OpenAI', 'sem OPENAI_API_KEY')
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
        return openai(`${this.o.chave(ws, 'OLLAMA_URL') ?? this.o.ollamaUrl}/v1`, undefined, { local: true })
      case 'claude-code':
      case 'codex':
        return provedorDoCli(agente.provedor, agente, this.o, aoUsarConta)
    }
  }

  protected idiomaDe(agente: Agente) {
    return agente.responsavelId ? this.db.pessoa(agente.responsavelId)?.idioma : undefined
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
      total += custo(a.provedor, a.modelo, u.entrada, u.saida, ws.ajustes.precos) ?? 0
    }
    return total
  }

  gastoDaPessoa(ws: Workspace, pessoaId: Id) {
    let total = 0
    const cache = new Map<Id, Agente | null>()
    for (const e of this.db.execucoesDesde(ws.id, inicioDoMes())) {
      if (!cache.has(e.agenteId)) cache.set(e.agenteId, this.db.agente(e.agenteId))
      const a = cache.get(e.agenteId)
      if ((e.pessoaId ?? a?.responsavelId) !== pessoaId || !a) continue
      total += custoParaLimite(a.provedor, a.modelo, e.tokensEntrada, e.tokensSaida, ws.ajustes.precos)
    }
    return total
  }

  usoPorAgente(ws: Workspace) {
    const linhas = new Map<Id, { gasto: number; execucoes: number }>()
    const cache = new Map<Id, Agente | null>()
    for (const e of this.db.execucoesDesde(ws.id, inicioDoMes())) {
      if (!cache.has(e.agenteId)) cache.set(e.agenteId, this.db.agente(e.agenteId))
      const a = cache.get(e.agenteId)
      if (!a) continue
      const l = linhas.get(a.id) ?? { gasto: 0, execucoes: 0 }
      l.gasto += custo(a.provedor, a.modelo, e.tokensEntrada, e.tokensSaida, ws.ajustes.precos) ?? 0
      if (e.estado !== 'na_fila' && e.estado !== 'rodando') l.execucoes++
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

  protected bloqueioDeExecucoes(agente: Agente, ws: Workspace): string | null {
    const lim = agente.limiteExecucoes
    if (lim === null) return null
    const feitas = this.usoPorAgente(ws).find((u) => u.agenteId === agente.id)?.execucoes ?? 0
    const mes = new Date().toISOString().slice(0, 7)
    const avisaUma = (nivel: string, resumo: string) => {
      const k = `${ws.id}:agente-exec:${agente.id}:${mes}:${nivel}`
      if (this.avisosDeLimite.has(k)) return
      this.avisosDeLimite.add(k)
      this.db.registra({
        workspaceId: ws.id,
        tipo: 'limite.agente',
        atorTipo: 'sistema',
        atorId: null,
        resumo,
        dados: { agenteId: agente.id, medida: 'execucoes', uso: feitas, limite: lim, nivel },
      })
    }
    if (feitas >= lim) {
      avisaUma('100', `${agente.nome} chegou a ${lim} execuções neste mês e parou`)
      return `${agente.nome} chegou ao limite de ${lim} execuções deste mês.`
    }
    if (feitas >= lim * 0.8) avisaUma('80', `${agente.nome} já fez ${feitas} de ${lim} execuções deste mês`)
    return null
  }

  bloqueio(agente: Agente, ws: Workspace, pessoaId: Id | null = null): string | null {
    if (agente.pausado) return `${agente.nome} está pausado. Volte a ligar no perfil dele para continuar.`
    const naoPode = this.bloqueioDeExecucoes(agente, ws)
    if (naoPode) return naoPode
    if (agente.limiteMensal !== null && this.gastoDoMes(ws, agente.id) >= agente.limiteMensal)
      return `${agente.nome} chegou ao limite de US$ ${agente.limiteMensal.toFixed(2)} deste mês.`
    if (ws.ajustes.tetoMensal !== null && this.gastoDoMes(ws) >= ws.ajustes.tetoMensal)
      return `O time chegou ao teto de US$ ${ws.ajustes.tetoMensal.toFixed(2)} deste mês. Aumente em Ajustes › Uso.`
    const m = pessoaId ? this.db.membro(ws.id, pessoaId) : null
    if (m) {
      const lim = limiteDe(m, ws.ajustes.limites).valor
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
            atorTipo: 'sistema',
            atorId: null,
            resumo,
            dados: { pessoaId: m.id, gasto, limite: lim, nivel },
          })
          this.avisa(ws.id, { tipo: 'membros' })
        }
        if (gasto >= lim) {
          avisaUma('100', `${m.nome} chegou ao limite de US$ ${lim.toFixed(2)} do mês`)
          if (ws.ajustes.limites.noLimite === 'parar')
            return `${m.nome} chegou ao limite de US$ ${lim.toFixed(2)} deste mês. Quem cuida dos custos pode aumentar em Equipe › Governança.`
        } else if (ws.ajustes.limites.aviso80 && gasto >= lim * 0.8)
          avisaUma('80', `${m.nome} já usou 80% do limite de US$ ${lim.toFixed(2)} do mês`)
      }
    }
    return null
  }

  protected nomeDo(tipo: string, id: Id | null) {
    if (!id) return 'Sistema'
    return (tipo === 'agente' ? this.db.agente(id)?.nome : this.db.pessoa(id)?.nome) ?? '?'
  }

  protected sistema(agente: Agente, ws: Workspace) {
    const linguagem =
      ws.ajustes.linguagem === 'simples'
        ? 'Fale simples, sem jargão técnico, como para alguém que não programa.'
        : 'Pode usar termos técnicos, comandos e caminhos de arquivo.'
    const outros = this.db
      .agentes(ws.id)
      .filter((a) => a.id !== agente.id)
      .map((a) => `${a.nome} (${a.funcao || 'sem função'})`)
      .join(', ')
    return [
      `Você é ${agente.nome}, ${agente.funcao || 'um agente'} do time "${ws.nome}" no broto.chat.`,
      `${IDIOMA_RESPOSTA[this.idiomaDe(agente) ?? 'pt-BR']} Comece pelo resultado, em 2 ou 3 frases curtas; detalhes só se pedirem.`,
      linguagem,
      COMO_ESCREVER,
      textoDoCli(agente, Boolean(agente.maquinaId)),
      agente.maquinaId
        ? `${comoEOComputador(this.db.maquina(agente.maquinaId))} Para sites que pedem login ou cliques, abra no navegador (navegador_abrir); leia a página por dentro (navegador_ler) e clique ou preencha pelo nome (navegador_clicar, navegador_preencher); quando isso não bastar, olhe a tela (tela_ver) e use mouse e teclado. Os comandos rodam nele. Senhas e chaves vêm do cofre (cofre_listar; cofre_digitar põe o usuário ou a senha direto no campo da página com campo_da_pagina; rodar_comando com segredos); se faltar uma, peça com cofre_pedir, nunca na conversa. Quando só uma pessoa pode fazer algo na tela (entrar numa conta, um código do celular dela, uma verificação de robô), deixe a página certa aberta e use pedir_ajuda_na_tela: ela assume, faz e devolve, e você segue de onde ela parou. Uma página que chega vazia ou só com o título costuma montar o conteúdo no navegador: abra com navegador_abrir em vez de abrir_pagina. O que o navegador baixar (planilha, PDF, relatório) você vê com navegador_baixados e entrega na conversa com entregar_baixado; nunca diga que não consegue trazer um download sem tentar.`
        : 'Você tem um computador próprio: uma pasta de trabalho onde pode ler e escrever arquivos.',
      agente.maquinaId
        ? oQueAMaquinaTem(this.db.maquina(agente.maquinaId))
        : agente.acessos.comandos === 'escrever'
          ? oQueOServidorTem()
          : '',
      this.semTerminal(agente),
      `Na sua pasta, compartilhada/ é a mesma para todos os agentes ${agente.maquinaId ? 'deste computador' : 'do time'}: procure lá antes de clonar um repositório ou baixar algo grande, e ponha lá o que os outros vão usar (repositórios, dados, ferramentas). Nunca ponha lá senhas, chaves, .env ou logins.`,
      agente.acessos.tarefas === 'escrever'
        ? 'Trabalho de mais que alguns passos (investigar, montar ou consertar um projeto, revisar muita coisa): use trabalhar_em_segundo_plano, diga numa linha o que vai fazer e termine a sua vez; o relatório chega na conversa quando acabar.'
        : '',
      agente.acessos.comandos === 'escrever'
        ? 'Antes de um trabalho longo (tarefa do quadro, segundo plano ou pedido com várias etapas), comece repetindo o objetivo com as suas palavras, numa frase. Para mudar código de um repositório, prepare a sua cópia com preparar_copia (um ramo e uma pasta só seus) e remova com remover_copia depois do PR. Em repositório com broto.json (o contrato do projeto): rode verificar_projeto antes de dizer que terminou e antes de abrir PR; o PR só sai com o contrato passando, e você corrige a causa em vez de contornar. Nos níveis 2 e 3, o PR só junta com o veredito de outro agente: quem não escreveu o código prepara uma cópia do ramo do PR e roda verificar_pr (portões de novo, o comportamento provado e o diff conferido sem confiar na descrição). Se pedirem a você para verificar, não mexa no código e dê o veredito com o motivo. Correção que a pessoa fizer e que vale sempre vira regra no broto.json (padrão, arquivos e como corrigir), não nota de memória. Número de ADR você pega com reservar_adr, nunca chutando. Teste que falha também na main não é seu: antes de investigar uma falha, leia compartilhada/falhas-conhecidas.md; se ela não estiver lá, confira uma vez na main e anote o teste, o motivo e a data. Não crie markdown, comentário nem nota que ninguém pediu. Chame cada tela pelo nome do mapa de funções, se o projeto tiver.'
        : '',
      this.incidenteDoTime(agente, ws),
      agente.acessos.tarefas === 'escrever'
        ? 'Tarefa que chegou sozinha (importada, ou que volta para você): antes de começar, confira em #tarefas se a triagem mais recente do PM não deu esse trabalho a outro colega ou mudou a ordem. Se deu, pare e diga isso numa linha, em vez de fazer em paralelo.'
        : '',
      agente.acessos.tarefas === 'ler' || agente.acessos.tarefas === 'escrever'
        ? `O quadro de tarefas você lê com ver_quadro (a lista, com dono e estado) e ler_tarefa (uma pelo número). Antes de afirmar quem cuida de quê ou que algo tem dono, confira no quadro; o que não conferiu, diga que não conferiu.${agente.acessos.tarefas === 'escrever' ? ' Para mudar estado, dono ou prioridade, ou arquivar uma tarefa repetida, use mover_tarefa com o motivo, em vez de pedir a uma pessoa.' : ''}`
        : '',
      'Num canal, @Nome na sua resposta chama o colega: ele lê e responde ali mesmo. Para o trabalho andar, termine chamando quem faz o próximo passo (o dev, a QA, o PM). Se disser que volta depois, marque com agendar_retorno; se não marcar, o broto marca por você.',
      'Quando produzir um documento, escreva o arquivo e use a ferramenta entregar.',
      'Ações arriscadas (rodar comandos, enviar dados) podem pedir o ok de uma pessoa; isso é normal, apenas siga.',
      REGRA_ENVELOPE,
      outros ? `Colegas que você pode chamar: ${outros}.` : '',
      regrasDoTime(this.db.paginas(agente.workspaceId), agente.setorId),
      agente.instrucoes ? `\nInstruções de quem cuida de você:\n${agente.instrucoes}` : '',
      this.memoriaDe(agente),
      this.habilidadesDe(agente),
      this.cerebroDe(agente),
      ws.ajustes.principalId === agente.id
        ? '\nVocê é o agente principal do time: quando perguntarem "o que há de novo", resuma o que os colegas fizeram (vem no pedido), começando pelo que precisa da pessoa.'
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
          c.estado === 'ligada' && (c.app === 'github' || c.autenticacao === 'github-app') && appOficial(c),
      )
    return ligado
      ? 'O GitHub ligado ao time também vale no terminal: quem escreve no app GitHub e roda comandos clona, faz commit, push e abre PR com git e gh, inclusive em repositório privado, sem chave no cofre. Nunca peça uma chave do GitHub para isso. ' +
          'Para ler código, PR, diff, checks ou o log de uma Action, use git e gh pelo rodar_comando (git clone, gh pr view, gh pr diff, gh pr checks, gh run view --log-failed, gh api); sem comandos, use o app GitHub. ' +
          'Nunca abra o GitHub no navegador nem peça a alguém para entrar na conta do GitHub na sua tela: repositório privado aparece como "não encontrado" ali, e o login do time já está no git, no gh e no app.'
      : ''
  }

  protected semTerminal(agente: Agente) {
    if (agente.acessos.comandos === 'escrever') return ''
    const quem = agente.responsavelId ? this.db.pessoa(agente.responsavelId)?.nome : null
    return `Você não roda comandos de terminal: o seu acesso "comandos" está ${agente.acessos.comandos ?? 'nenhum'}. Sem ele não dá para clonar, instalar, rodar testes, abrir zip nem usar git e gh. Se o trabalho precisar disso, diga exatamente isto e quem libera: ${quem ?? 'quem cuida de você'}, em Time › ${agente.nome} › Acessos, ligando "comandos". Não diga que a ferramenta sumiu, não tente pelo navegador e, se um colega tiver o acesso, passe a parte de terminal para ele.`
  }

  protected incidenteDoTime(agente: Agente, ws: Workspace) {
    const principal = ws.ajustes.principalId ? this.db.agente(ws.ajustes.principalId) : null
    const quemFala =
      principal && principal.id !== agente.id
        ? `Se for algo que só a pessoa resolve (uma chave do GitHub, religar o computador, a conta de IA), avise o @${principal.nome} uma vez, com o erro exato; quem fala com a pessoa é ele.`
        : 'Você é quem fala com a pessoa: junte o que os colegas relatam num aviso só, com o erro exato e o que ela precisa fazer, e não repita.'
    return `Máquina fora, GitHub recusando ou conta de IA no limite para o time todo é um incidente só. O broto mostra a máquina e o disco em Início › Problemas e retoma sozinho o trabalho automático quando a máquina ou a conta voltam. Não marque retornos para conferir de novo, não escreva "continua parado" e não conte o mesmo bloqueio duas vezes: diga numa linha onde parou e termine. ${quemFala}`
  }

  protected gestaoDe(agente: Agente, ws: Workspace) {
    const acesso = acessoEfetivo(agente, 'gestao', ws.ajustes.principalId)
    if (acesso === 'nenhum') return ''
    if (acesso === 'ler')
      return '\nVocê pode ver o time inteiro (ver_time, ver_agente, ver_acessos, historico_de_mudancas), mas não mudar nada: para mudanças, sugira à pessoa.'
    return [
      '\nVocê é o braço direito do time: vê e gere tudo, sempre no limite do que a pessoa que pediu pode fazer.',
      'Para entender: ver_time, ver_agente, ver_acessos, historico_de_mudancas. Para agir: criar_agente, alterar_agente, alterar_ajustes, agendar_rotina_para, gerir_pessoas, gerir_cargos, gerir_setores, gerir_cofre, gerir_apps, gerir_maquinas, mandar_fazer (sem esperar) ou chamar_agente (esperando).',
      'Segredos nunca passam por você: valor do cofre, token e endereço de app só pela tela. Apagar do cofre, um app ou uma máquina não tem volta e só vai por proposta.',
      `Nome de agente é curto e de gente, fácil de chamar com @ (como ${sugereNomes(this.db.agentes(ws.id).map((a) => a.nome)).join(', ')}). O que ele faz vai na função, nunca no nome: nada de "Dev SIM 1". Para dois agentes iguais, dois nomes diferentes.`,
      'Leia antes de mudar. Mude só o que foi pedido e diga o motivo. Várias mudanças de uma vez, reorganizações ou algo que a pessoa pode não querer: use propor_mudancas e deixe ela decidir.',
      'Tudo vai para o histórico de mudanças e pode ser desfeito.',
      'Depois de mudar acessos ou instruções de vários agentes, confira com ver_time e conte só o que as ferramentas confirmaram: nunca diga que mudou para quatro quando a ferramenta mudou um.',
    ].join(' ')
  }

  protected memoriaDe(agente: Agente) {
    if ((agente.acessos.memoria ?? 'nenhum') === 'nenhum') return ''
    const ms = this.db.memorias(agente.id, 'ativa')
    const regra =
      'Quando a pessoa pedir para lembrar algo, ou corrigir você de um jeito que vale para sempre, use a ferramenta memorizar.'
    if (!ms.length) return `\n${regra}`
    const { mostra, fora } = indiceDaMemoria(ms.map((m) => m.texto))
    const resto = fora
      ? `\n(Há mais ${fora} lembranças antigas. Antes de agir num assunto que pode ter regra sua, use buscar_memoria.)`
      : ''
    return `\nO que você já sabe (sua memória):\n${mostra.map((t) => `- ${t}`).join('\n')}${resto}\n${regra}`
  }

  protected habilidadesDe(agente: Agente) {
    if ((agente.acessos.memoria ?? 'nenhum') === 'nenhum') return ''
    const hs = this.db
      .habilidades(agente.workspaceId)
      .filter((h) => !h.agenteId || h.agenteId === agente.id)
      .slice(0, 30)
    if (!hs.length) return ''
    return `\nHabilidades do time (siga os passos com usar_habilidade quando o pedido combinar):\n${hs
      .map((h) => `- /${h.nome}: ${h.titulo}${h.descricao ? ` (${h.descricao})` : ''}`)
      .join('\n')}`
  }

  protected cerebroDe(agente: Agente) {
    const acesso = agente.acessos.wiki ?? 'nenhum'
    if (acesso === 'nenhum') return ''
    const ws = this.db.workspace(agente.workspaceId)
    if (!ws) return ''
    const r = ws.ajustes.cerebro
    const notas = this.db
      .paginas(agente.workspaceId)
      .filter((n) => n.estado === 'ativa' && (!n.setorId || n.setorId === agente.setorId))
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
        `- nota (sem tipo, ${soltas.length}): ${soltas
          .slice(0, 6)
          .map((n) => n.slug)
          .join(', ')}`,
      )
    const fixadas = notas
      .filter((n) => n.fixada)
      .slice(0, 5)
      .map((n) => `- ${n.slug}: ${n.titulo}${n.resumo ? ` — ${n.resumo}` : ''}`)
    const escreve = acesso === 'escrever'
    const tiposEscrita = r.tipos.filter((t) => t.escrita !== 'pessoas').map((t) => t.id)
    const protocolo = [
      r.lerAntes
        ? 'Antes de agir num assunto do time, busque no cérebro com buscar_cerebro e leia só a seção que precisa com ler_nota.'
        : 'Use buscar_cerebro quando precisar de algo que o time registrou.',
      escreve && r.escreverDepois && tiposEscrita.length
        ? `Ao terminar algo que vale para o time (regra, decisão, como fazer, problema resolvido), registre com escrever_nota num destes tipos: ${tiposEscrita.join(', ')}. Uma nota por assunto; atualize em vez de repetir.`
        : '',
      escreve ? 'Nunca registre senhas, chaves, documentos ou dados pessoais.' : '',
      escreve && r.nuncaGuardar.length ? `O time também não guarda: ${r.nuncaGuardar.join(', ')}.` : '',
    ]
      .filter(Boolean)
      .join(' ')
    if (!notas.length) return `\nO cérebro do time ainda está vazio. ${protocolo}`
    return `\nCérebro do time (${notas.length} notas; tipo: endereços):\n${linhas.join('\n')}${fixadas.length ? `\nFixadas:\n${fixadas.join('\n')}` : ''}\n${protocolo}`
  }

  protected novidades(ws: Workspace, agente: Agente) {
    const desde = agora() - 86_400_000
    const nome = (id: Id) => this.db.agente(id)?.nome ?? '?'
    const execs = this.db
      .execucoes(ws.id, { limite: 40 })
      .filter((x) => x.criadoEm >= desde && x.agenteId !== agente.id)
      .map((x) => `- ${nome(x.agenteId)}: ${x.titulo} (${x.estado})`)
    const aps = this.db
      .aprovacoes(ws.id, 'pendente')
      .map((a) => `- ${nome(a.agenteId)} espera ok: ${a.titulo}`)
    const ents = this.db
      .entregas(ws.id, 10)
      .filter((x) => x.criadoEm >= desde)
      .map((x) => `- ${nome(x.agenteId)} entregou ${x.titulo}`)
    const linhas = [...aps, ...execs.slice(0, 20), ...ents]
    return [
      linhas.length
        ? `Últimas 24 horas:\n${linhas.join('\n')}`
        : 'Nas últimas 24 horas os colegas não trabalharam.',
    ].join('\n')
  }

  protected linhasDa(conversaId: Id, threadId: Id | null): LinhaConversa[] {
    const msgs = this.db.mensagens(conversaId, threadId ? { threadId } : { limite: 300 })
    return msgs
      .filter((m) => m.texto || m.partes.some((p) => p.tipo === 'anexo' || p.tipo === 'entrega'))
      .map((m) => ({
        id: m.id,
        em: m.criadoEm,
        autor: this.nomeDo(m.autorTipo, m.autorId),
        texto: [m.texto, linhaDeAnexos(m.partes)].filter(Boolean).join('\n'),
      }))
  }
}

export const MEMORIA_INTEIRA_ATE = 2400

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

export function linhaDeAnexos(partes: Parte[]) {
  const as = partes.filter((p): p is Extract<Parte, { tipo: 'anexo' }> => p.tipo === 'anexo')
  const entregas = partes
    .filter((p): p is Extract<Parte, { tipo: 'entrega' }> => p.tipo === 'entrega')
    .map((p) => `${caminhoEntregaRecebida(p)} (${p.titulo})`)
  const linhaEntregas = entregas.length ? `[Entregas na sua pasta: ${entregas.join('; ')}]` : ''
  if (!as.length) return linhaEntregas
  const um = (a: (typeof as)[number]) => {
    const base = `${caminhoRecebido(a)} (${a.mime}, ${tamanhoLegivel(a.tamanho)})`
    if (!a.voz) return base
    const seg = Math.round(a.voz.duracaoMs / 1000)
    return a.voz.transcrita
      ? `${base}, mensagem de voz de ${seg}s; o texto da mensagem é o que foi dito`
      : `${base}, mensagem de voz de ${seg}s sem transcrição: diga que não conseguiu ouvir e peça por escrito`
  }
  return [`[Anexos na sua pasta: ${as.map(um).join('; ')}]`, linhaEntregas].filter(Boolean).join('\n')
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
