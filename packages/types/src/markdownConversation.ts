import type { Message, Part } from './conversation'
import { readableSize } from './files'
import { createTranslator } from './i18n'
import { typeCatalogs } from './texts'
import type { WorkspaceLanguage } from './workspace'

export interface MessageForExport {
  autor: string
  mensagem: Pick<Message, 'texto' | 'partes' | 'criadoEm' | 'respostas'>
}

export interface ConversationForExport {
  idioma: WorkspaceLanguage
  titulo: string
  onde: string
  fuso: string
  exportadaEm: number
  mensagens: MessageForExport[]
}

export const exportTranslator = (language: WorkspaceLanguage) =>
  createTranslator<string>(typeCatalogs, language)

type ExportTranslator = ReturnType<typeof exportTranslator>

function when(t: number, timezone: string, language: WorkspaceLanguage) {
  try {
    return new Intl.DateTimeFormat(language, {
      timeZone: timezone,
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

const singleLine = (t: string) => t.replace(/\s+/g, ' ').trim()

function markdownPart(p: Part, language: WorkspaceLanguage, translator: ExportTranslator): string {
  const { t: translate, plural: translatePlural } = translator
  switch (p.tipo) {
    case 'attachment':
      return `> ${translate('chatMd.attachment', { name: p.nome, size: readableSize(p.tamanho, language === 'en' ? 'en' : 'pt-BR') })}${p.voz ? `, ${translate('chatMd.voice', { seconds: Math.round(p.voz.duracaoMs / 1000) })}` : ''}`
    case 'delivery':
      return `> ${translate('chatMd.delivery', { title: p.titulo, format: p.formato.toUpperCase() })}`
    case 'page':
      return `> ${translate(p.nova ? 'chatMd.pageNew' : 'chatMd.pageUpdated', { title: p.titulo })}`
    case 'memory':
      return `> ${translate('chatMd.remembered', { text: singleLine(p.texto) })}`
    case 'error':
      return p.waiting ? '' : `> ${translate('chatMd.error', { text: singleLine(p.texto) })}`
    case 'change':
      return `> ${translate('chatMd.changed', { title: singleLine(p.titulo) })}${p.desfeita ? ` (${translate('chatMd.undone')})` : ''}`
    case 'choices': {
      const r = p.resposta ? p.opcoes[p.resposta.opcao] : undefined
      return [
        `> ${translate('chatMd.options', { question: singleLine(p.pergunta) })}`,
        ...p.opcoes.map((o) => `> - ${o}${o === r ? ` (${translate('chatMd.chosen')})` : ''}`),
      ].join('\n')
    }
    case 'poll': {
      const votes = p.opcoes.map(() => 0)
      for (const es of Object.values(p.votos)) for (const i of es) if (votes[i] !== undefined) votes[i]++
      return [
        `> ${translate(p.fechada ? 'chatMd.pollClosed' : 'chatMd.poll', { question: singleLine(p.pergunta) })}`,
        ...p.opcoes.map((o, i) => `> - ${o}: ${translatePlural('chatMd.votes', votes[i] ?? 0)}`),
      ].join('\n')
    }
    default:
      return ''
  }
}

export function markdownConversation(c: ConversationForExport): string {
  const translator = exportTranslator(c.idioma)
  const { t: translate, plural: translatePlural } = translator
  const lines = [
    `# ${c.titulo}`,
    '',
    `${c.onde} · ${translate('chatMd.exportedAt', { when: when(c.exportadaEm, c.fuso, c.idioma), zone: c.fuso })}`,
    '',
  ]
  if (c.mensagens.length === 0) lines.push(`_${translate('chatMd.noMessages')}_`, '')
  for (const { autor, mensagem: m } of c.mensagens) {
    lines.push('---', '', `**${autor}** · ${when(m.criadoEm, c.fuso, c.idioma)}`, '')
    if (m.texto.trim()) lines.push(m.texto.trim(), '')
    const extra = m.partes.map((p) => markdownPart(p, c.idioma, translator)).filter(Boolean)
    if (extra.length) lines.push(...extra, '')
    if (m.respostas) lines.push(`_${translatePlural('chatMd.threadReplies', m.respostas)}_`, '')
  }
  return `${lines.join('\n').trimEnd()}\n`
}
