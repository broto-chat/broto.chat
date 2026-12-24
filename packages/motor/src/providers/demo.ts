import { AGENT_NAMES, dateTimeInTimezone, type WorkspaceLanguage } from '@broto/tipos'
import { coreTranslator } from '../catalogs/core'
import type { Call, Provider, RequestRecord, ResponseRecord, Turn } from '../history'

export function demo(language?: WorkspaceLanguage): Provider {
  const { t } = coreTranslator(language)
  let n = 0
  const call = (name: string, args: Record<string, unknown>): Call => ({
    id: `demo-${++n}-${Date.now()}`,
    nome: name,
    argumentos: args,
  })
  return {
    async responde(p: RequestRecord): Promise<ResponseRecord> {
      const last = p.turnos[p.turnos.length - 1] as Turn
      const has = (name: string) => p.ferramentas.some((f) => f.nome === name)
      const r = (text: string, calls: Call[] = []): ResponseRecord => ({
        texto: text,
        chamadas: calls,
        uso: { entrada: 0, saida: 0 },
      })

      if (last.papel === 'ferramenta') {
        const res = last.resultados
        if (res.some((x) => x.erro))
          return r(t('demo.naoConsegui', { erro: res.find((x) => x.erro)?.conteudo ?? '' }))
        const names = res.map((x) => x.nome)
        if (names.includes('escrever_arquivo') && has('entregar')) {
          const path = String(
            (p.turnos.at(-2) as Extract<Turn, { papel: 'assistente' }>).chamadas[0]?.argumentos.caminho ??
              'nota.md',
          )
          return r('', [call('entregar', { caminho: path, titulo: titleOf(path) })])
        }
        if (names.includes('entregar')) return r(t('demo.entregue'))
        if (names.includes('rodar_comando'))
          return r(t('demo.rodou', { saida: res[0]?.conteudo.slice(0, 400) ?? '' }))
        if (names.includes('criar_tarefa')) return r(t('demo.tarefa', { conteudo: res[0]?.conteudo ?? '' }))
        if (names.includes('agendar_retorno'))
          return r(t('demo.retorno', { conteudo: res[0]?.conteudo ?? '' }))
        if (names.includes('memorizar')) return r(t('demo.memorizou'))
        if (names.includes('navegador_abrir')) return r(t('demo.abriuNavegador'))
        if (names.includes('cofre_pedir'))
          return r(
            res[0]?.erro ? t('demo.cofreRecusado') : t('demo.cofreOk', { conteudo: res[0]?.conteudo ?? '' }),
          )
        if (names.includes('navegador_ler'))
          return r(t('demo.leuPagina', { conteudo: res[0]?.conteudo.slice(0, 1200) ?? '' }))
        if (names.includes('tela_ver')) return r(t('demo.olhouTela'))
        if (names.includes('escrever_nota')) return r(t('demo.nota', { conteudo: res[0]?.conteudo ?? '' }))
        if (names.includes('buscar_cerebro') || names.includes('ler_nota'))
          return r(t('demo.cerebro', { conteudo: res[0]?.conteudo.slice(0, 1200) ?? '' }))
        if (names.includes('chamar_agente'))
          return r(t('demo.pronto', { conteudo: res[0]?.conteudo.slice(0, 1200) ?? '' }))
        if (names.includes('salvar_habilidade'))
          return r(t('demo.pronto', { conteudo: res[0]?.conteudo ?? '' }))
        if (names.includes('listar_arquivos')) return r(t('demo.pasta', { conteudo: res[0]?.conteudo ?? '' }))
        return r(t('demo.feito', { conteudo: res[0]?.conteudo.slice(0, 300) ?? '' }))
      }

      const request =
        last.papel === 'usuario'
          ? (
              last.texto
                .split(/(?:^|\n)(?:Pedido|Tarefa|Rotina agendada|Request|Task|Scheduled routine): /)
                .pop() ?? ''
            ).trim()
          : ''
      const low = request.toLowerCase()
      const backtick = request.match(/`([^`]+)`/)?.[1]

      if (
        /\b(lembre que|lembra que|guarde que|memorize|anote que|prefiro|remember that|note that|i prefer)\b/.test(
          low,
        ) &&
        has('memorizar')
      ) {
        const fact = request.replace(
          /^.*?\b(lembre que|lembra que|guarde que|memorize( que)?|anote que|remember that|note that)\s*/i,
          '',
        )
        return r('', [call('memorizar', { texto: fact.charAt(0).toUpperCase() + fact.slice(1) })])
      }
      const firstLine = request.split('\n')[0] ?? ''
      const mark = Math.max(firstLine.indexOf('asked: ') + 7, firstLine.indexOf('pediu: ') + 7)
      const withoutPrefix = mark >= 7 ? firstLine.slice(mark) : firstLine
      const delegate =
        withoutPrefix.match(
          /^(?:peça|pede|pedir|pergunte|pergunta)\s+(?:ao|à|a|para o|para a)\s+([A-ZÀ-Ú][\wÀ-ú]+)\s+(?:(?:para|que|se)\s+)?(\S.*)$/is,
        ) ?? withoutPrefix.match(/^ask\s+([A-ZÀ-Ú][\wÀ-ú]+)\s+(?:to|that|if)\s+(\S.*)$/is)
      if (
        delegate?.[1] &&
        delegate[2] &&
        has('chamar_agente') &&
        !/\b(chave|senha|login|token|key|password)\b/.test(low)
      )
        return r('', [
          call('chamar_agente', {
            agente: delegate[1],
            pedido: delegate[2].trim(),
            contexto: `The person asked: ${request.slice(0, 300)}`,
          }),
        ])
      const address = request.match(/https?:\/\/[^\s)]+/)?.[0]
      if (
        address &&
        /\b(abra|abre|abrir|entre|acesse|navegue|open|go to|visit|browse)\b/.test(low) &&
        has('navegador_abrir')
      )
        return r('', [call('navegador_abrir', { url: address })])
      if (
        /\b(peça|pede|pedir|precisa d[ae]|ask for|request|need)\b.*\b(chave|senha|login|token|key|password)\b/.test(
          low,
        ) &&
        has('cofre_pedir')
      ) {
        const login = /\b(senha|login|password)\b/.test(low)
        const host = address ? new URL(address).host : ''
        const name = login ? host || 'Login' : (request.match(/\b[A-Z][A-Z0-9_]{2,}\b/)?.[0] ?? 'CHAVE_API')
        return r('', [
          call('cofre_pedir', {
            tipo: login ? 'login' : 'chave',
            nome: name,
            ...(address ? { site: address } : {}),
            motivo: t('demo.motivoCofre'),
          }),
        ])
      }
      if (
        /\b(leia|ler|resuma) (a|essa|esta) p[aá]gina\b|\b(read|summarize) (the|this) page\b/.test(low) &&
        has('navegador_ler')
      )
        return r('', [call('navegador_ler', {})])
      if (
        /\b(sua tela|olhe a tela|veja a tela|your screen|look at the screen)\b/.test(low) &&
        has('tela_ver')
      )
        return r('', [call('tela_ver', {})])
      if (
        /\b(documente|registre|coloque|escreva|anote|document|record|write|note)\b.*\b(wiki|c[ée]rebro|brain)\b/.test(
          low,
        ) &&
        has('escrever_nota')
      ) {
        const subject =
          request
            .replaceAll(' in the brain', ' no cérebro')
            .replaceAll(' in the wiki', ' na wiki')
            .replace(
              /^.*?\b(documente|registre|coloque|escreva|anote)( n[oa] (wiki|c[ée]rebro))?( que| sobre| o| a)?\s*/i,
              '',
            )
            .replace(/\s*n[oa] (wiki|c[ée]rebro).*$/i, '') || t('demo.notasDoTime')
        const title = subject.charAt(0).toUpperCase() + subject.slice(1, 60)
        return r('', [
          call('escrever_nota', {
            tipo: 'licao',
            titulo: title,
            resumo: title,
            corpo: `## ${t('demo.oQueAconteceu')}\n\n${request}\n`,
          }),
        ])
      }
      if (/\b(wiki|c[ée]rebro|brain)\b/.test(low) && has('buscar_cerebro')) {
        const search = request.match(/(?:sobre|about) ([^?.!]+)/i)?.[1]?.trim() ?? request
        return r('', [call('buscar_cerebro', { consulta: search })])
      }
      if (
        /\b(salve (isso )?como habilidade|save (this )?as a skill)\b/.test(low) &&
        has('salvar_habilidade')
      ) {
        const name = request.match(/\/([a-z0-9-]+)/i)?.[1] ?? 'minha-habilidade'
        return r('', [
          call('salvar_habilidade', { nome: name, titulo: name.replace(/-/g, ' '), instrucao: request }),
        ])
      }
      if (/\b(rode|roda|rodar|execute|comando|run|command)\b/.test(low) && has('rodar_comando')) {
        return r(t('demo.vouRodar'), [call('rodar_comando', { comando: backtick ?? 'ls -la' })])
      }
      if (
        /\b(escreva|escrever|crie um arquivo|arquivo|relatório|documento|write|file|report|document)\b/.test(
          low,
        ) &&
        has('escrever_arquivo')
      ) {
        const path = low.includes('relatório') || low.includes('report') ? 'relatorio.md' : 'nota.md'
        return r('', [
          call('escrever_arquivo', {
            caminho: path,
            conteudo: `# ${titleOf(path)}\n\n${t('demo.arquivoPedido', { pedido: request })}\n\n${t('demo.arquivoEscritoEm', { quando: dateTimeInTimezone(Date.now(), 'America/Sao_Paulo') })}\n`,
          }),
        ])
      }
      if (/\b(crie|cria|criar|monte|create|build)\b.*\bagent(?:e|es|s)?\b/.test(low) && has('criar_agente')) {
        const freeStillName =
          AGENT_NAMES.find((n) => n !== 'Seiva' && !p.sistema.includes(`${n} (`)) ?? 'Tutu'
        const fn = /\b(dev|c[oó]digo|programa|code|program)/.test(low)
          ? t('demo.funcaoDev')
          : (request
              .match(/agent(?:e|es|s)? (?:de|para|que cuide de|for|to handle) ([^.,!?]{3,40})/i)?.[1]
              ?.trim() ?? t('demo.funcaoGeral'))
        return r('', [
          call('criar_agente', {
            dados: {
              nome: freeStillName,
              funcao: fn,
              instrucoes: t('demo.instrucoesAgente', { nome: freeStillName, funcao: fn.toLowerCase() }),
            },
            motivo: request,
          }),
        ])
      }
      if (/\b(tarefa|task)\b/.test(low) && has('criar_tarefa')) {
        return r('', [
          call('criar_tarefa', {
            titulo: request.replace(/^.*(?:tarefa|task)( para| for)?:?\s*/i, '').slice(0, 80) || request,
          }),
        ])
      }
      if (/\b(lembre|retorno|volte|depois|remind|follow up|later)\b/.test(low) && has('agendar_retorno')) {
        return r('', [call('agendar_retorno', { em_minutos: 60, motivo: request })])
      }
      if (/\b(pasta|arquivos|folder|files)\b/.test(low) && has('listar_arquivos')) {
        return r('', [call('listar_arquivos', {})])
      }
      return r(t('demo.padrao'))
    },
  }
}

function titleOf(path: string) {
  const base = path.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' ')
  return base.charAt(0).toUpperCase() + base.slice(1)
}
