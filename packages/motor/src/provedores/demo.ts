import { AGENT_NAMES, dateTimeInTimezone, type WorkspaceLanguage } from '@broto/tipos'
import { tradutorNucleo } from '../catalogos/nucleo'
import type { Chamada, Pedido, Provedor, Resposta, Turno } from '../historico'

export function demo(idioma?: WorkspaceLanguage): Provedor {
  const { t } = tradutorNucleo(idioma)
  let n = 0
  const chamada = (nome: string, argumentos: Record<string, unknown>): Chamada => ({
    id: `demo-${++n}-${Date.now()}`,
    nome,
    argumentos,
  })
  return {
    async responde(p: Pedido): Promise<Resposta> {
      const ultimo = p.turnos[p.turnos.length - 1] as Turno
      const tem = (nome: string) => p.ferramentas.some((f) => f.nome === nome)
      const r = (texto: string, chamadas: Chamada[] = []): Resposta => ({
        texto,
        chamadas,
        uso: { entrada: 0, saida: 0 },
      })

      if (ultimo.papel === 'ferramenta') {
        const res = ultimo.resultados
        if (res.some((x) => x.erro))
          return r(t('demo.naoConsegui', { erro: res.find((x) => x.erro)?.conteudo ?? '' }))
        const nomes = res.map((x) => x.nome)
        if (nomes.includes('escrever_arquivo') && tem('entregar')) {
          const caminho = String(
            (p.turnos.at(-2) as Extract<Turno, { papel: 'assistente' }>).chamadas[0]?.argumentos.caminho ??
              'nota.md',
          )
          return r('', [chamada('entregar', { caminho, titulo: tituloDe(caminho) })])
        }
        if (nomes.includes('entregar')) return r(t('demo.entregue'))
        if (nomes.includes('rodar_comando'))
          return r(t('demo.rodou', { saida: res[0]?.conteudo.slice(0, 400) ?? '' }))
        if (nomes.includes('criar_tarefa')) return r(t('demo.tarefa', { conteudo: res[0]?.conteudo ?? '' }))
        if (nomes.includes('agendar_retorno'))
          return r(t('demo.retorno', { conteudo: res[0]?.conteudo ?? '' }))
        if (nomes.includes('memorizar')) return r(t('demo.memorizou'))
        if (nomes.includes('navegador_abrir')) return r(t('demo.abriuNavegador'))
        if (nomes.includes('cofre_pedir'))
          return r(
            res[0]?.erro ? t('demo.cofreRecusado') : t('demo.cofreOk', { conteudo: res[0]?.conteudo ?? '' }),
          )
        if (nomes.includes('navegador_ler'))
          return r(t('demo.leuPagina', { conteudo: res[0]?.conteudo.slice(0, 1200) ?? '' }))
        if (nomes.includes('tela_ver')) return r(t('demo.olhouTela'))
        if (nomes.includes('escrever_nota')) return r(t('demo.nota', { conteudo: res[0]?.conteudo ?? '' }))
        if (nomes.includes('buscar_cerebro') || nomes.includes('ler_nota'))
          return r(t('demo.cerebro', { conteudo: res[0]?.conteudo.slice(0, 1200) ?? '' }))
        if (nomes.includes('chamar_agente'))
          return r(t('demo.pronto', { conteudo: res[0]?.conteudo.slice(0, 1200) ?? '' }))
        if (nomes.includes('salvar_habilidade'))
          return r(t('demo.pronto', { conteudo: res[0]?.conteudo ?? '' }))
        if (nomes.includes('listar_arquivos')) return r(t('demo.pasta', { conteudo: res[0]?.conteudo ?? '' }))
        return r(t('demo.feito', { conteudo: res[0]?.conteudo.slice(0, 300) ?? '' }))
      }

      const pedido =
        ultimo.papel === 'usuario'
          ? (
              ultimo.texto
                .split(/(?:^|\n)(?:Pedido|Tarefa|Rotina agendada|Request|Task|Scheduled routine): /)
                .pop() ?? ''
            ).trim()
          : ''
      const baixo = pedido.toLowerCase()
      const crase = pedido.match(/`([^`]+)`/)?.[1]

      if (
        /\b(lembre que|lembra que|guarde que|memorize|anote que|prefiro|remember that|note that|i prefer)\b/.test(
          baixo,
        ) &&
        tem('memorizar')
      ) {
        const fato = pedido.replace(
          /^.*?\b(lembre que|lembra que|guarde que|memorize( que)?|anote que|remember that|note that)\s*/i,
          '',
        )
        return r('', [chamada('memorizar', { texto: fato.charAt(0).toUpperCase() + fato.slice(1) })])
      }
      const primeiraLinha = pedido.split('\n')[0] ?? ''
      const marca = Math.max(primeiraLinha.indexOf('asked: ') + 7, primeiraLinha.indexOf('pediu: ') + 7)
      const semPrefixo = marca >= 7 ? primeiraLinha.slice(marca) : primeiraLinha
      const delegar =
        semPrefixo.match(
          /^(?:peça|pede|pedir|pergunte|pergunta)\s+(?:ao|à|a|para o|para a)\s+([A-ZÀ-Ú][\wÀ-ú]+)\s+(?:(?:para|que|se)\s+)?(\S.*)$/is,
        ) ?? semPrefixo.match(/^ask\s+([A-ZÀ-Ú][\wÀ-ú]+)\s+(?:to|that|if)\s+(\S.*)$/is)
      if (
        delegar?.[1] &&
        delegar[2] &&
        tem('chamar_agente') &&
        !/\b(chave|senha|login|token|key|password)\b/.test(baixo)
      )
        return r('', [
          chamada('chamar_agente', {
            agente: delegar[1],
            pedido: delegar[2].trim(),
            contexto: `The person asked: ${pedido.slice(0, 300)}`,
          }),
        ])
      const endereco = pedido.match(/https?:\/\/[^\s)]+/)?.[0]
      if (
        endereco &&
        /\b(abra|abre|abrir|entre|acesse|navegue|open|go to|visit|browse)\b/.test(baixo) &&
        tem('navegador_abrir')
      )
        return r('', [chamada('navegador_abrir', { url: endereco })])
      if (
        /\b(peça|pede|pedir|precisa d[ae]|ask for|request|need)\b.*\b(chave|senha|login|token|key|password)\b/.test(
          baixo,
        ) &&
        tem('cofre_pedir')
      ) {
        const login = /\b(senha|login|password)\b/.test(baixo)
        const host = endereco ? new URL(endereco).host : ''
        const nome = login ? host || 'Login' : (pedido.match(/\b[A-Z][A-Z0-9_]{2,}\b/)?.[0] ?? 'CHAVE_API')
        return r('', [
          chamada('cofre_pedir', {
            tipo: login ? 'login' : 'chave',
            nome,
            ...(endereco ? { site: endereco } : {}),
            motivo: t('demo.motivoCofre'),
          }),
        ])
      }
      if (
        /\b(leia|ler|resuma) (a|essa|esta) p[aá]gina\b|\b(read|summarize) (the|this) page\b/.test(baixo) &&
        tem('navegador_ler')
      )
        return r('', [chamada('navegador_ler', {})])
      if (
        /\b(sua tela|olhe a tela|veja a tela|your screen|look at the screen)\b/.test(baixo) &&
        tem('tela_ver')
      )
        return r('', [chamada('tela_ver', {})])
      if (
        /\b(documente|registre|coloque|escreva|anote|document|record|write|note)\b.*\b(wiki|c[ée]rebro|brain)\b/.test(
          baixo,
        ) &&
        tem('escrever_nota')
      ) {
        const assunto =
          pedido
            .replaceAll(' in the brain', ' no cérebro')
            .replaceAll(' in the wiki', ' na wiki')
            .replace(
              /^.*?\b(documente|registre|coloque|escreva|anote)( n[oa] (wiki|c[ée]rebro))?( que| sobre| o| a)?\s*/i,
              '',
            )
            .replace(/\s*n[oa] (wiki|c[ée]rebro).*$/i, '') || t('demo.notasDoTime')
        const titulo = assunto.charAt(0).toUpperCase() + assunto.slice(1, 60)
        return r('', [
          chamada('escrever_nota', {
            tipo: 'licao',
            titulo,
            resumo: titulo,
            corpo: `## ${t('demo.oQueAconteceu')}\n\n${pedido}\n`,
          }),
        ])
      }
      if (/\b(wiki|c[ée]rebro|brain)\b/.test(baixo) && tem('buscar_cerebro')) {
        const busca = pedido.match(/(?:sobre|about) ([^?.!]+)/i)?.[1]?.trim() ?? pedido
        return r('', [chamada('buscar_cerebro', { consulta: busca })])
      }
      if (
        /\b(salve (isso )?como habilidade|save (this )?as a skill)\b/.test(baixo) &&
        tem('salvar_habilidade')
      ) {
        const nome = pedido.match(/\/([a-z0-9-]+)/i)?.[1] ?? 'minha-habilidade'
        return r('', [
          chamada('salvar_habilidade', { nome, titulo: nome.replace(/-/g, ' '), instrucao: pedido }),
        ])
      }
      if (/\b(rode|roda|rodar|execute|comando|run|command)\b/.test(baixo) && tem('rodar_comando')) {
        return r(t('demo.vouRodar'), [chamada('rodar_comando', { comando: crase ?? 'ls -la' })])
      }
      if (
        /\b(escreva|escrever|crie um arquivo|arquivo|relatório|documento|write|file|report|document)\b/.test(
          baixo,
        ) &&
        tem('escrever_arquivo')
      ) {
        const caminho = baixo.includes('relatório') || baixo.includes('report') ? 'relatorio.md' : 'nota.md'
        return r('', [
          chamada('escrever_arquivo', {
            caminho,
            conteudo: `# ${tituloDe(caminho)}\n\n${t('demo.arquivoPedido', { pedido })}\n\n${t('demo.arquivoEscritoEm', { quando: dateTimeInTimezone(Date.now(), 'America/Sao_Paulo') })}\n`,
          }),
        ])
      }
      if (
        /\b(crie|cria|criar|monte|create|build)\b.*\bagent(?:e|es|s)?\b/.test(baixo) &&
        tem('criar_agente')
      ) {
        const nomeAindaLivre =
          AGENT_NAMES.find((n) => n !== 'Seiva' && !p.sistema.includes(`${n} (`)) ?? 'Tutu'
        const funcao = /\b(dev|c[oó]digo|programa|code|program)/.test(baixo)
          ? t('demo.funcaoDev')
          : (pedido
              .match(/agent(?:e|es|s)? (?:de|para|que cuide de|for|to handle) ([^.,!?]{3,40})/i)?.[1]
              ?.trim() ?? t('demo.funcaoGeral'))
        return r('', [
          chamada('criar_agente', {
            dados: {
              nome: nomeAindaLivre,
              funcao,
              instrucoes: t('demo.instrucoesAgente', { nome: nomeAindaLivre, funcao: funcao.toLowerCase() }),
            },
            motivo: pedido,
          }),
        ])
      }
      if (/\b(tarefa|task)\b/.test(baixo) && tem('criar_tarefa')) {
        return r('', [
          chamada('criar_tarefa', {
            titulo: pedido.replace(/^.*(?:tarefa|task)( para| for)?:?\s*/i, '').slice(0, 80) || pedido,
          }),
        ])
      }
      if (/\b(lembre|retorno|volte|depois|remind|follow up|later)\b/.test(baixo) && tem('agendar_retorno')) {
        return r('', [chamada('agendar_retorno', { em_minutos: 60, motivo: pedido })])
      }
      if (/\b(pasta|arquivos|folder|files)\b/.test(baixo) && tem('listar_arquivos')) {
        return r('', [chamada('listar_arquivos', {})])
      }
      return r(t('demo.padrao'))
    },
  }
}

function tituloDe(caminho: string) {
  const base = caminho.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' ')
  return base.charAt(0).toUpperCase() + base.slice(1)
}
