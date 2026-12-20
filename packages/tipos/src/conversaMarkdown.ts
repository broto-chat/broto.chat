import { tamanhoLegivel } from './arquivos'
import type { Mensagem, Parte } from './conversa'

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
    return new Intl.DateTimeFormat('pt-BR', {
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
      return `> Anexo: ${p.nome} (${tamanhoLegivel(p.tamanho)})${p.voz ? `, mensagem de voz de ${Math.round(p.voz.duracaoMs / 1000)} s` : ''}`
    case 'entrega':
      return `> Entrega: ${p.titulo} (${p.formato.toUpperCase()})`
    case 'pagina':
      return `> ${p.nova ? 'Página nova' : 'Página atualizada'} no cérebro: ${p.titulo}`
    case 'memoria':
      return `> Lembrou: ${umaLinha(p.texto)}`
    case 'erro':
      return `> Erro: ${umaLinha(p.texto)}`
    case 'mudanca':
      return `> Mudou: ${umaLinha(p.titulo)}${p.desfeita ? ' (desfeito)' : ''}`
    case 'escolhas': {
      const r = p.resposta ? p.opcoes[p.resposta.opcao] : undefined
      return [
        `> Opções: ${umaLinha(p.pergunta)}`,
        ...p.opcoes.map((o) => `> - ${o}${o === r ? ' (escolhida)' : ''}`),
      ].join('\n')
    }
    case 'enquete': {
      const votos = p.opcoes.map(() => 0)
      for (const es of Object.values(p.votos)) for (const i of es) if (votos[i] !== undefined) votos[i]++
      return [
        `> Enquete${p.fechada ? ' (fechada)' : ''}: ${umaLinha(p.pergunta)}`,
        ...p.opcoes.map((o, i) => `> - ${o}: ${votos[i]} ${votos[i] === 1 ? 'voto' : 'votos'}`),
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
    `${c.onde} · exportada em ${quando(c.exportadaEm, c.fuso)} (${c.fuso})`,
    '',
  ]
  if (c.mensagens.length === 0) linhas.push('_Nenhuma mensagem._', '')
  for (const { autor, mensagem: m } of c.mensagens) {
    linhas.push('---', '', `**${autor}** · ${quando(m.criadoEm, c.fuso)}`, '')
    if (m.texto.trim()) linhas.push(m.texto.trim(), '')
    const extras = m.partes.map(parteEmMarkdown).filter(Boolean)
    if (extras.length) linhas.push(...extras, '')
    if (m.respostas)
      linhas.push(`_${m.respostas} ${m.respostas === 1 ? 'resposta' : 'respostas'} na thread._`, '')
  }
  return `${linhas.join('\n').trimEnd()}\n`
}
