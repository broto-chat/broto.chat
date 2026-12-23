import { traduz } from './i18n'
import type { Id } from './id'
import type { PaginaWiki } from './memoria'
import { comTextos } from './textosLazy'

export interface SecaoModelo {
  titulo: string
  dica: string
}

export type Escrita = 'livre' | 'revisao' | 'pessoas'

export interface TipoNota {
  id: string
  nome: string
  descricao: string
  icone: string
  cor: string
  secoes: SecaoModelo[]
  escrita: Escrita
  revisarDias: number | null
  modelo: string
}

export interface RegrasCerebro {
  tipos: TipoNota[]
  modelos: string[]
  nuncaGuardar: string[]
  lerAntes: boolean
  escreverDepois: boolean
  orcamento: number
}

const secao = (chave: string): SecaoModelo =>
  comTextos({}, { titulo: `${chave}.title`, dica: `${chave}.hint` })

type TipoBruto = Omit<TipoNota, 'nome' | 'descricao'>

const comNomes = (t: TipoBruto): TipoNota =>
  comTextos(t, { nome: `brain.${t.id}.name`, descricao: `brain.${t.id}.description` })

const TIPOS_GERAL: TipoNota[] = (
  [
    {
      id: 'empresa',
      icone: 'grade',
      cor: 'ouro',
      secoes: [secao('brain.empresa.s1'), secao('brain.empresa.s2'), secao('brain.empresa.s3')],
      escrita: 'pessoas',
      revisarDias: 180,
      modelo: 'geral',
    },
    {
      id: 'processo',
      icone: 'tarefas',
      cor: 'bleu',
      secoes: [
        secao('brain.processo.s1'),
        secao('brain.processo.s2'),
        secao('brain.processo.s3'),
        secao('brain.processo.s4'),
      ],
      escrita: 'revisao',
      revisarDias: 120,
      modelo: 'geral',
    },
    {
      id: 'regra',
      icone: 'regras',
      cor: 'rose',
      secoes: [
        secao('brain.regra.s1'),
        secao('brain.regra.s2'),
        secao('brain.regra.s3'),
        secao('brain.regra.s4'),
      ],
      escrita: 'revisao',
      revisarDias: 180,
      modelo: 'geral',
    },
    {
      id: 'decisao',
      icone: 'bandeira',
      cor: 'violet',
      secoes: [
        secao('brain.decisao.s1'),
        secao('brain.decisao.s2'),
        secao('brain.decisao.s3'),
        secao('brain.decisao.s4'),
      ],
      escrita: 'revisao',
      revisarDias: null,
      modelo: 'geral',
    },
    {
      id: 'cliente',
      icone: 'pessoas',
      cor: 'turquoise',
      secoes: [secao('brain.cliente.s1'), secao('brain.cliente.s2'), secao('brain.cliente.s3')],
      escrita: 'revisao',
      revisarDias: 90,
      modelo: 'geral',
    },
    {
      id: 'licao',
      icone: 'aviso',
      cor: 'orange',
      secoes: [secao('brain.licao.s1'), secao('brain.licao.s2'), secao('brain.licao.s3')],
      escrita: 'livre',
      revisarDias: null,
      modelo: 'geral',
    },
    {
      id: 'glossario',
      icone: 'wiki',
      cor: 'vert',
      secoes: [secao('brain.glossario.s1'), secao('brain.glossario.s2')],
      escrita: 'livre',
      revisarDias: null,
      modelo: 'geral',
    },
  ] satisfies TipoBruto[]
).map(comNomes)

const TIPOS_DEV: TipoNota[] = (
  [
    {
      id: 'arquitetura',
      icone: 'pilha',
      cor: 'bleu',
      secoes: [secao('brain.arquitetura.s1'), secao('brain.arquitetura.s2'), secao('brain.arquitetura.s3')],
      escrita: 'revisao',
      revisarDias: 120,
      modelo: 'desenvolvimento',
    },
    {
      id: 'dominio',
      icone: 'grade',
      cor: 'violet',
      secoes: [
        secao('brain.dominio.s1'),
        secao('brain.dominio.s2'),
        secao('brain.dominio.s3'),
        secao('brain.dominio.s4'),
        secao('brain.dominio.s5'),
      ],
      escrita: 'revisao',
      revisarDias: 120,
      modelo: 'desenvolvimento',
    },
    {
      id: 'integracao',
      icone: 'tomada',
      cor: 'turquoise',
      secoes: [
        secao('brain.integracao.s1'),
        secao('brain.integracao.s2'),
        secao('brain.integracao.s3'),
        secao('brain.integracao.s4'),
      ],
      escrita: 'revisao',
      revisarDias: 120,
      modelo: 'desenvolvimento',
    },
    {
      id: 'ambiente',
      icone: 'ajustes',
      cor: 'ambre',
      secoes: [secao('brain.ambiente.s1'), secao('brain.ambiente.s2'), secao('brain.ambiente.s3')],
      escrita: 'revisao',
      revisarDias: 90,
      modelo: 'desenvolvimento',
    },
    {
      id: 'padrao',
      icone: 'regras',
      cor: 'vert',
      secoes: [secao('brain.padrao.s1'), secao('brain.padrao.s2'), secao('brain.padrao.s3')],
      escrita: 'revisao',
      revisarDias: 180,
      modelo: 'desenvolvimento',
    },
    {
      id: 'adr',
      icone: 'bandeira',
      cor: 'violet',
      secoes: [secao('brain.adr.s1'), secao('brain.adr.s2'), secao('brain.adr.s3'), secao('brain.adr.s4')],
      escrita: 'revisao',
      revisarDias: null,
      modelo: 'desenvolvimento',
    },
    {
      id: 'bug',
      icone: 'aviso',
      cor: 'rose',
      secoes: [secao('brain.bug.s1'), secao('brain.bug.s2'), secao('brain.bug.s3'), secao('brain.bug.s4')],
      escrita: 'livre',
      revisarDias: null,
      modelo: 'desenvolvimento',
    },
    {
      id: 'divida',
      icone: 'pilha',
      cor: 'orange',
      secoes: [
        secao('brain.divida.s1'),
        secao('brain.divida.s2'),
        secao('brain.divida.s3'),
        secao('brain.divida.s4'),
      ],
      escrita: 'livre',
      revisarDias: 90,
      modelo: 'desenvolvimento',
    },
    {
      id: 'runbook',
      icone: 'terminal',
      cor: 'ambre',
      secoes: [
        secao('brain.runbook.s1'),
        secao('brain.runbook.s2'),
        secao('brain.runbook.s3'),
        secao('brain.runbook.s4'),
      ],
      escrita: 'revisao',
      revisarDias: 90,
      modelo: 'desenvolvimento',
    },
  ] satisfies TipoBruto[]
).map(comNomes)

export const MODELOS_CEREBRO: Record<string, { nome: string; descricao: string; tipos: TipoNota[] }> = {
  geral: comTextos(
    { tipos: TIPOS_GERAL },
    { nome: 'brain.model.geral.name', descricao: 'brain.model.geral.description' },
  ),
  desenvolvimento: comTextos(
    { tipos: TIPOS_DEV },
    { nome: 'brain.model.desenvolvimento.name', descricao: 'brain.model.desenvolvimento.description' },
  ),
}

export const REGRAS_CEREBRO_PADRAO: RegrasCerebro = {
  tipos: TIPOS_GERAL,
  modelos: ['geral'],
  nuncaGuardar: [],
  lerAntes: true,
  escreverDepois: true,
  orcamento: 6000,
}

export const TIPO_SOLTO: TipoNota = comTextos(
  {
    id: 'nota',
    icone: 'wiki',
    cor: 'ouro',
    secoes: [],
    escrita: 'revisao',
    revisarDias: null,
    modelo: 'proprio',
  },
  { nome: 'brain.loose.name', descricao: 'brain.loose.description' },
)

export const tipoDe = (regras: RegrasCerebro, id: string) =>
  regras.tipos.find((t) => t.id === id) ?? TIPO_SOLTO

export function aplicaModelo(regras: RegrasCerebro, modelo: string): RegrasCerebro {
  const m = MODELOS_CEREBRO[modelo]
  if (!m) return regras
  const novos = m.tipos.filter((t) => !regras.tipos.some((x) => x.id === t.id))
  return { ...regras, tipos: [...regras.tipos, ...novos], modelos: [...new Set([...regras.modelos, modelo])] }
}

export const corpoModelo = (t: TipoNota) => t.secoes.map((x) => `## ${x.titulo}\n\n`).join('')

const PADROES_SENSIVEIS: [RegExp, string][] = [
  [/\b(sk|pk|rk)[-_](live|test|proj|ant)?[-_]?[A-Za-z0-9]{16,}/, 'looks like an API key'],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}/, 'looks like a GitHub token'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'looks like an AWS key'],
  [/\bxox[abpr]-[A-Za-z0-9-]{10,}/, 'looks like a Slack token'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'contains a private key'],
  [/\b(senha|password|passwd|secret)\s*[:=]\s*\S{4,}/i, 'contains a written password'],
  [/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/, 'contains a CPF'],
  [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, 'looks like an access token (JWT)'],
]

const luhn = (n: string) => {
  let soma = 0
  for (let i = 0; i < n.length; i++) {
    let d = Number(n[n.length - 1 - i])
    if (i % 2) {
      d *= 2
      if (d > 9) d -= 9
    }
    soma += d
  }
  return soma % 10 === 0
}

export function confereSensivel(texto: string, proibidas: string[] = []): string[] {
  const motivos = PADROES_SENSIVEIS.filter(([r]) => r.test(texto)).map(([, m]) => m)
  for (const m of texto.matchAll(/\b(?:\d[ -]?){13,19}\b/g)) {
    const n = m[0].replace(/\D/g, '')
    if (n.length >= 13 && luhn(n)) {
      motivos.push('looks like a card number')
      break
    }
  }
  const baixo = texto.toLowerCase()
  for (const p of proibidas) {
    const t = p.trim().toLowerCase()
    if (t && baixo.includes(t)) motivos.push(`mentions "${p.trim()}", which the team does not keep here`)
  }
  return [...new Set(motivos)]
}

export interface SecaoNota {
  titulo: string
  texto: string
}

export function secoesDe(corpo: string): SecaoNota[] {
  const out: SecaoNota[] = []
  let atual: SecaoNota = { titulo: traduz('brain.opening'), texto: '' }
  let abertura = true
  for (const linha of corpo.split('\n')) {
    const m = linha.match(/^##\s+(.+?)\s*$/)
    if (m) {
      if (atual.texto.trim() || !abertura) out.push(atual)
      atual = { titulo: m[1] ?? '', texto: '' }
      abertura = false
    } else atual.texto += `${linha}\n`
  }
  if (atual.texto.trim() || !abertura) out.push(atual)
  return out.map((x) => ({ ...x, texto: x.texto.trim() }))
}

const semAcento = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export const achaSecao = (corpo: string, nome: string) =>
  secoesDe(corpo).find((x) => semAcento(x.titulo).includes(semAcento(nome.trim())))

export function completaSecoes(corpo: string, t: TipoNota): string {
  const tem = secoesDe(corpo).map((x) => semAcento(x.titulo))
  const faltam = t.secoes.filter((x) => !tem.includes(semAcento(x.titulo)))
  if (!faltam.length) return corpo
  return `${corpo.trimEnd()}\n\n${faltam.map((x) => `## ${x.titulo}\n\n`).join('')}`.trimStart()
}

export function linksDe(corpo: string): string[] {
  const out = new Set<string>()
  for (const m of corpo.matchAll(/\[\[([^\]|#]+)(?:[#|][^\]]*)?\]\]/g)) {
    const alvo = m[1]?.trim().split('/').pop()
    if (alvo) out.add(semAcento(alvo).replace(/\s+/g, '-'))
  }
  return [...out]
}

export function cortaNoOrcamento(texto: string, orcamento: number): { texto: string; cortou: boolean } {
  if (texto.length <= orcamento) return { texto, cortou: false }
  const pedaco = texto.slice(0, orcamento)
  const fim = pedaco.lastIndexOf('\n\n')
  return { texto: (fim > orcamento * 0.6 ? pedaco.slice(0, fim) : pedaco).trimEnd(), cortou: true }
}

export const tokensDe = (texto: string) => Math.ceil(texto.length / 4)

const termos = (consulta: string) =>
  semAcento(consulta)
    .split(/[^a-z0-9]+/)
    .filter((x) => x.length > 1)

export function pontuaNota(
  n: Pick<PaginaWiki, 'titulo' | 'resumo' | 'tags' | 'corpo'>,
  consulta: string,
): number {
  const ts = termos(consulta)
  if (!ts.length) return 0
  const campos: [string, number][] = [
    [semAcento(n.titulo), 5],
    [semAcento(n.resumo), 3],
    [semAcento(n.tags.join(' ')), 3],
    [semAcento(n.corpo), 1],
  ]
  let total = 0
  let achados = 0
  for (const t of ts) {
    let deste = 0
    for (const [c, peso] of campos) {
      const vezes = c.split(t).length - 1
      if (vezes) deste += peso * Math.min(3, vezes)
    }
    if (deste) achados++
    total += deste
  }
  return achados ? total * (achados / ts.length) : 0
}

export function trechoDe(corpo: string, consulta: string, largura = 160): string {
  const plano = corpo.replace(/\s+/g, ' ')
  const base = semAcento(plano)
  for (const t of termos(consulta)) {
    const i = base.indexOf(t)
    if (i >= 0) {
      const de = Math.max(0, i - largura / 3)
      return `${de > 0 ? '…' : ''}${plano.slice(de, de + largura).trim()}…`
    }
  }
  return ''
}

export interface SaudeCerebro {
  quebrados: { notaId: Id; titulo: string; alvo: string }[]
  semResumo: Id[]
  vencidas: Id[]
  orfas: Id[]
  sugeridas: Id[]
  propostas: Id[]
  vazias: Id[]
  total: number
}

export function saudeDo(notas: PaginaWiki[], regras: RegrasCerebro, agora = Date.now()): SaudeCerebro {
  const ativas = notas.filter((n) => n.estado !== 'archived')
  const slugs = new Set(ativas.map((n) => n.slug))
  const entradas = new Map<string, number>()
  const quebrados: SaudeCerebro['quebrados'] = []
  for (const n of ativas) {
    for (const alvo of linksDe(n.corpo)) {
      if (!slugs.has(alvo)) quebrados.push({ notaId: n.id, titulo: n.titulo, alvo })
      else entradas.set(alvo, (entradas.get(alvo) ?? 0) + 1)
    }
  }
  const vence = (n: PaginaWiki) => {
    const dias = tipoDe(regras, n.tipo).revisarDias
    return dias !== null && n.estado === 'active' && agora - n.revisadaEm > dias * 86_400_000
  }
  return {
    quebrados,
    semResumo: ativas.filter((n) => n.estado === 'active' && !n.resumo.trim()).map((n) => n.id),
    vencidas: ativas.filter(vence).map((n) => n.id),
    orfas: ativas
      .filter((n) => n.estado === 'active' && !n.fixada && !entradas.get(n.slug) && !linksDe(n.corpo).length)
      .map((n) => n.id),
    sugeridas: ativas.filter((n) => n.estado === 'suggested').map((n) => n.id),
    propostas: ativas.filter((n) => n.proposta).map((n) => n.id),
    vazias: ativas
      .filter((n) => n.estado === 'active' && secoesDe(n.corpo).every((x) => !x.texto))
      .map((n) => n.id),
    total: ativas.length,
  }
}

const yamlStr = (v: string) => (/^[\w\- .À-ú]*$/.test(v) && v.trim() === v ? v : JSON.stringify(v))

export function paraMarkdown(n: PaginaWiki, regras: RegrasCerebro): { caminho: string; conteudo: string } {
  const t = tipoDe(regras, n.tipo)
  const dia = (x: number) => new Date(x).toISOString().slice(0, 10)
  const fm = [
    '---',
    `title: ${yamlStr(n.titulo)}`,
    `type: ${n.tipo}`,
    `status: ${n.estado === 'active' ? 'active' : n.estado === 'suggested' ? 'draft' : 'deprecated'}`,
    `summary: ${yamlStr(n.resumo)}`,
    `tags: [${n.tags.map(yamlStr).join(', ')}]`,
    `created: ${dia(n.criadoEm)}`,
    `updated: ${dia(n.atualizadoEm)}`,
    `reviewed: ${dia(n.revisadaEm)}`,
    ...(n.sempre ? ['always: true'] : []),
    '---',
    '',
  ].join('\n')
  return {
    caminho: `${semAcento(t.id).replace(/[^a-z0-9]+/g, '-')}/${n.slug}.md`,
    conteudo: `${fm}# ${n.titulo}\n\n${n.corpo}\n`,
  }
}

export interface NotaImportada {
  slug: string
  titulo: string
  tipo: string
  resumo: string
  tags: string[]
  corpo: string
  sempre: boolean
}

export function deMarkdown(caminho: string, texto: string, regras: RegrasCerebro): NotaImportada {
  let corpo = texto.replace(/\r\n/g, '\n')
  const fm: Record<string, string> = {}
  const m = corpo.match(/^---\n([\s\S]*?)\n---\n?/)
  if (m) {
    for (const linha of (m[1] ?? '').split('\n')) {
      const kv = linha.match(/^([\w-]+):\s*(.*)$/)
      if (kv?.[1]) fm[kv[1]] = (kv[2] ?? '').trim()
    }
    corpo = corpo.slice(m[0].length)
  }
  const tira = (v = '') => v.replace(/^["']|["']$/g, '')
  const h1 = corpo.match(/^#\s+(.+)\n+/)
  const arquivo = caminho.split('/').pop()?.replace(/\.md$/i, '') ?? 'nota'
  const titulo = tira(fm.title) || h1?.[1]?.trim() || arquivo
  if (h1 && h1[1]?.trim() === titulo) corpo = corpo.slice(h1[0].length)
  const pasta = semAcento(caminho.split('/').slice(-2, -1)[0] ?? '')
  const tipo =
    regras.tipos.find((t) => t.id === tira(fm.type))?.id ??
    regras.tipos.find(
      (t) => pasta && (pasta.includes(t.id) || pasta.includes(semAcento(t.nome).split(' ')[0] ?? '_')),
    )?.id ??
    'nota'
  const tags = (fm.tags ?? '')
    .replace(/^\[|\]$/g, '')
    .split(',')
    .map((x) => tira(x.trim()))
    .filter(Boolean)
  return {
    slug:
      semAcento(arquivo)
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'nota',
    titulo,
    tipo,
    resumo: tira(fm.summary ?? fm.description ?? ''),
    tags,
    corpo: corpo.trim(),
    sempre: tira(fm.always) === 'true',
  }
}

export const LIMITE_SEMPRE = 16_000

export function regrasSempre(
  notas: PaginaWiki[],
  setorId?: Id | null,
  limite = LIMITE_SEMPRE,
): { entram: PaginaWiki[]; cortadas: PaginaWiki[] } {
  const vale = notas
    .filter((n) => n.sempre && n.estado === 'active')
    .filter((n) => setorId === undefined || !n.setorId || n.setorId === setorId)
    .sort((a, b) => Number(Boolean(a.setorId)) - Number(Boolean(b.setorId)) || a.criadoEm - b.criadoEm)
  const entram: PaginaWiki[] = []
  const cortadas: PaginaWiki[] = []
  let usado = 0
  for (const n of vale) {
    const custo = n.titulo.length + n.corpo.length
    if (!cortadas.length && usado + custo <= limite) {
      entram.push(n)
      usado += custo
    } else cortadas.push(n)
  }
  return { entram, cortadas }
}

export type MudancaDaNota = Partial<
  Pick<
    PaginaWiki,
    'titulo' | 'corpo' | 'slug' | 'fixada' | 'sempre' | 'tipo' | 'resumo' | 'tags' | 'setorId'
  > & {
    estado: 'active' | 'archived'
  }
>
