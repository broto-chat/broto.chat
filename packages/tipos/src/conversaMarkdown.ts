import { tamanhoLegivel } from './arquivos'
import type { Mensagem, Parte } from './conversa'
import { localeDaTela, traduz, traduzPlural } from './i18n'

export interface MensagemParaExportar {
  autor: string
  mensagem: Pick<Mensagem, 'texto' | 'partes' | 'criadoEm' | 'respostas'>
}

export interface ConversaParaExportar {
  titulo: string
  onde: string
  fuso: string
  exportadaEm: number
  mensagens: MensagemParaExportar[]
}

function quando(t: number, fuso: string) {
  try {
    return new Intl.DateTimeFormat(localeDaTela(), {
      timeZone: fuso,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(t))
  } catch {
    return new Date(t).toISOString().slice(0, 16).replace('T', ' ')
  }
}

const umaLinha = (t: string) => t.replace(/\s+/g, ' ').trim()

function parteEmMarkdown(p: Parte): string {
  switch (p.tipo) {
    case 'anexo':
      return `> ${traduz('chatMd.attachment', { name: p.nome, size: tamanhoLegivel(p.tamanho) })}${p.voz ? `, ${traduz('chatMd.voice', { seconds: Math.round(p.voz.duracaoMs / 1000) })}` : ''}`
    case 'entrega':
      return `> ${traduz('chatMd.delivery', { title: p.titulo, format: p.formato.toUpperCase() })}`
    case 'pagina':
      return `> ${traduz(p.nova ? 'chatMd.pageNew' : 'chatMd.pageUpdated', { title: p.titulo })}`
    case 'memoria':
      return `> ${traduz('chatMd.remembered', { text: umaLinha(p.texto) })}`
    case 'erro':
      return `> ${traduz('chatMd.error', { text: umaLinha(p.texto) })}`
    case 'mudanca':
      return `> ${traduz('chatMd.changed', { title: umaLinha(p.titulo) })}${p.desfeita ? ` (${traduz('chatMd.undone')})` : ''}`
    case 'escolhas': {
      const r = p.resposta ? p.opcoes[p.resposta.opcao] : undefined
      return [
        `> ${traduz('chatMd.options', { question: umaLinha(p.pergunta) })}`,
        ...p.opcoes.map((o) => `> - ${o}${o === r ? ` (${traduz('chatMd.chosen')})` : ''}`),
      ].join('\n')
    }
    case 'enquete': {
      const votos = p.opcoes.map(() => 0)
      for (const es of Object.values(p.votos)) for (const i of es) if (votos[i] !== undefined) votos[i]++
      return [
        `> ${traduz(p.fechada ? 'chatMd.pollClosed' : 'chatMd.poll', { question: umaLinha(p.pergunta) })}`,
        ...p.opcoes.map((o, i) => `> - ${o}: ${traduzPlural('chatMd.votes', votos[i] ?? 0)}`),
      ].join('\n')
    }
    default:
      return ''
  }
}

export function conversaEmMarkdown(c: ConversaParaExportar): string {
  const linhas = [
    `# ${c.titulo}`,
    '',
    `${c.onde} · ${traduz('chatMd.exportedAt', { when: quando(c.exportadaEm, c.fuso), zone: c.fuso })}`,
    '',
  ]
  if (c.mensagens.length === 0) linhas.push(`_${traduz('chatMd.noMessages')}_`, '')
  for (const { autor, mensagem: m } of c.mensagens) {
    linhas.push('---', '', `**${autor}** · ${quando(m.criadoEm, c.fuso)}`, '')
    if (m.texto.trim()) linhas.push(m.texto.trim(), '')
    const extras = m.partes.map(parteEmMarkdown).filter(Boolean)
    if (extras.length) linhas.push(...extras, '')
    if (m.respostas) linhas.push(`_${traduzPlural('chatMd.threadReplies', m.respostas)}_`, '')
  }
  return `${linhas.join('\n').trimEnd()}\n`
}
