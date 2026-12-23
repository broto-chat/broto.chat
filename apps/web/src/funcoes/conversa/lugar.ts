import type { Mensagem } from '@broto/tipos'
import { t } from '../../comum/i18n'

export const minha = (m: Mensagem, eu: string) => m.autorTipo === 'pessoa' && m.autorId === eu

export function primeiraNova(mensagens: Mensagem[], naoLidas: number, eu: string): string | null {
  if (naoLidas <= 0) return null
  let falta = naoLidas
  for (let i = mensagens.length - 1; i >= 0; i--) {
    const m = mensagens[i] as Mensagem
    if (minha(m, eu)) continue
    falta--
    if (falta === 0) return i === 0 ? null : m.id
  }
  return null
}

export function chegadasNaRecarga(antes: Mensagem[], depois: Mensagem[], eu: string): Mensagem[] {
  const vistas = new Set(antes.map((m) => m.id))
  return depois.filter((m) => !vistas.has(m.id) && !minha(m, eu))
}

export function quemFalou(nomes: string[]): string {
  const unicos = [...new Set(nomes.filter(Boolean))]
  if (unicos.length <= 1) return unicos.join('')
  if (unicos.length === 2) return t('chat.who.two', { a: unicos[0] as string, b: unicos[1] as string })
  return t('chat.who.more', { a: unicos[0] as string, n: unicos.length - 1 })
}

export function marcou(m: Mensagem, nomePessoa: string): boolean {
  const nomes = [nomePessoa, nomePessoa.split(' ')[0] ?? '']
    .filter(Boolean)
    .map((n) => n.toLowerCase().replace(/\s+/g, ''))
  if (!nomes.length) return false
  return [...m.texto.matchAll(/@([\p{L}\d_-]+)/gu)].some((x) => nomes.includes((x[1] ?? '').toLowerCase()))
}

export interface Chegadas {
  n: number
  quem: string
  marcaram: boolean
}

export function resumoChegadas(
  novas: Mensagem[],
  nomeDe: (m: Mensagem) => string,
  nomePessoa: string,
): Chegadas {
  return {
    n: novas.length,
    quem: quemFalou(novas.map(nomeDe)),
    marcaram: novas.some((m) => marcou(m, nomePessoa)),
  }
}

export function rotuloBotao(c: Chegadas, fimDaResposta: boolean): { texto: string; aria: string } {
  if (fimDaResposta) return { texto: t('chat.jump.endOfReply'), aria: t('chat.jump.endOfReplyLabel') }
  if (!c.n) return { texto: '', aria: t('chat.jump.latest') }
  const conta = t(c.n === 1 ? 'chat.jump.new.one' : 'chat.jump.new.other', { n: c.n })
  const detalhe = c.marcaram ? t('chat.jump.mentioned') : c.quem
  return {
    texto: conta,
    aria: `${t('chat.jump.latest')}: ${conta}${detalhe ? `, ${detalhe}` : ''}`,
  }
}

export function anuncio(n: number, quemMarcou: string | null): string {
  if (quemMarcou) return t('chat.arrived.mentionedBy', { quem: quemMarcou })
  if (!n) return ''
  return t(n === 1 ? 'chat.arrived.one' : 'chat.arrived.other', { n })
}

export function decideRolagem(p: {
  noFim: boolean
  lendoResposta: boolean
  minha: boolean
  deAgente: boolean
  alturaUltima: number
  visivel: number
  jaAbriu?: boolean
}): 'fim' | 'inicio' | 'fica' {
  if (p.minha) return 'fim'
  if (!p.noFim || p.lendoResposta) return 'fica'
  if (p.deAgente && !p.jaAbriu && p.alturaUltima > p.visivel - 24) return 'inicio'
  return 'fim'
}
