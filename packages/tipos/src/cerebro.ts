import type { Id } from './id'
import type { PaginaWiki } from './memoria'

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

const secao = (titulo: string, dica: string): SecaoModelo => ({ titulo, dica })

const TIPOS_GERAL: TipoNota[] = [
  {
    id: 'empresa',
    nome: 'Empresa',
    descricao: 'Quem somos, o que vendemos, para quem, e como falamos',
    icone: 'grade',
    cor: 'ouro',
    secoes: [
      secao('Resumo', 'Em três linhas: o que a empresa faz e para quem'),
      secao('Produtos e serviços', 'O que vendemos, com nomes oficiais'),
      secao('Como falamos', 'Tom, palavras que usamos e que evitamos'),
    ],
    escrita: 'pessoas',
    revisarDias: 180,
    modelo: 'geral',
  },
  {
    id: 'processo',
    nome: 'Processo',
    descricao: 'Como fazemos algo, passo a passo',
    icone: 'tarefas',
    cor: 'bleu',
    secoes: [
      secao('Quando usar', 'Em que situação este processo vale'),
      secao('Passo a passo', 'Lista numerada, do começo ao fim'),
      secao('Quem participa', 'Papéis (não nomes) e quem decide'),
      secao('Cuidados', 'O que costuma dar errado'),
    ],
    escrita: 'revisao',
    revisarDias: 120,
    modelo: 'geral',
  },
  {
    id: 'regra',
    nome: 'Regra',
    descricao: 'Algo que sempre vale e não pode ser quebrado',
    icone: 'regras',
    cor: 'rose',
    secoes: [
      secao('Regra', 'Uma frase curta que dá para conferir'),
      secao('Por que existe', 'O problema que ela evita'),
      secao('Onde vale', 'Áreas, clientes ou situações'),
      secao('Se for quebrada', 'A consequência concreta'),
    ],
    escrita: 'revisao',
    revisarDias: 180,
    modelo: 'geral',
  },
  {
    id: 'decisao',
    nome: 'Decisão',
    descricao: 'O que escolhemos, por quê e o que descartamos',
    icone: 'bandeira',
    cor: 'violet',
    secoes: [
      secao('Contexto', 'O que estava acontecendo'),
      secao('Decisão', 'O que foi decidido'),
      secao('Alternativas', 'O que foi descartado e por quê'),
      secao('Consequências', 'O que muda daqui em diante'),
    ],
    escrita: 'revisao',
    revisarDias: null,
    modelo: 'geral',
  },
  {
    id: 'cliente',
    nome: 'Cliente ou parceiro',
    descricao: 'Combinados com uma empresa cliente, fornecedor ou parceiro',
    icone: 'pessoas',
    cor: 'turquoise',
    secoes: [
      secao('Quem é', 'A empresa e o que ela faz (sem dado pessoal)'),
      secao('O que combinamos', 'Prazos, escopo, preferências'),
      secao('Histórico', 'Fatos importantes, com data'),
    ],
    escrita: 'revisao',
    revisarDias: 90,
    modelo: 'geral',
  },
  {
    id: 'licao',
    nome: 'Lição aprendida',
    descricao: 'Algo que deu errado, a causa e o que mudou',
    icone: 'aviso',
    cor: 'orange',
    secoes: [
      secao('O que aconteceu', 'Fatos, com data'),
      secao('Causa', 'Por que aconteceu, não quem errou'),
      secao('O que mudou', 'O que fazemos diferente agora'),
    ],
    escrita: 'livre',
    revisarDias: null,
    modelo: 'geral',
  },
  {
    id: 'glossario',
    nome: 'Termo',
    descricao: 'O que uma palavra quer dizer aqui dentro',
    icone: 'wiki',
    cor: 'vert',
    secoes: [secao('Significado', 'Uma ou duas frases'), secao('Exemplo', 'Uma frase usando o termo')],
    escrita: 'livre',
    revisarDias: null,
    modelo: 'geral',
  },
]

const TIPOS_DEV: TipoNota[] = [
  {
    id: 'arquitetura',
    nome: 'Arquitetura',
    descricao: 'Visão macro: serviços, como conversam e por onde os dados passam',
    icone: 'pilha',
    cor: 'bleu',
    secoes: [
      secao('Resumo', 'O sistema em poucas linhas'),
      secao('Componentes', 'Serviços, pacotes e o papel de cada um'),
      secao('Fluxo principal', 'O caminho feliz, passo a passo ou em diagrama'),
    ],
    escrita: 'revisao',
    revisarDias: 120,
    modelo: 'desenvolvimento',
  },
  {
    id: 'dominio',
    nome: 'Domínio',
    descricao: 'Uma área do sistema: regras, cuidados e padrões',
    icone: 'grade',
    cor: 'violet',
    secoes: [
      secao('Resumo', 'O que esta área representa'),
      secao('Regras de negócio', 'Invariantes, com link para as regras'),
      secao('Pontos de atenção', 'O que conferir antes de mexer'),
      secao('Padrões', 'Como se faz aqui'),
      secao('Arquivos-chave', 'Caminhos dos arquivos mais importantes'),
    ],
    escrita: 'revisao',
    revisarDias: 120,
    modelo: 'desenvolvimento',
  },
  {
    id: 'integracao',
    nome: 'Integração',
    descricao: 'Um serviço externo: para que serve, como liga e o que quebra',
    icone: 'tomada',
    cor: 'turquoise',
    secoes: [
      secao('Para que serve', 'O que trazemos ou mandamos'),
      secao('Como liga', 'Autenticação e variáveis (nunca o valor)'),
      secao('Mapeamento', 'Campos daqui para lá'),
      secao('Problemas conhecidos', 'Limites, erros e contornos'),
    ],
    escrita: 'revisao',
    revisarDias: 120,
    modelo: 'desenvolvimento',
  },
  {
    id: 'ambiente',
    nome: 'Ambiente e configuração',
    descricao: 'Local, homologação, produção, variáveis e flags',
    icone: 'ajustes',
    cor: 'ambre',
    secoes: [
      secao('Onde roda', 'Endereços, portas e como subir'),
      secao('Variáveis', 'Nome e para que serve (nunca o valor)'),
      secao('Cuidados', 'O que aponta para produção sem avisar'),
    ],
    escrita: 'revisao',
    revisarDias: 90,
    modelo: 'desenvolvimento',
  },
  {
    id: 'padrao',
    nome: 'Padrão',
    descricao: 'Como escrevemos código aqui (testes, erros, logs, estilo)',
    icone: 'regras',
    cor: 'vert',
    secoes: [
      secao('Padrão', 'O que fazer'),
      secao('Exemplo', 'Um trecho curto'),
      secao('Evitar', 'O que não fazer'),
    ],
    escrita: 'revisao',
    revisarDias: 180,
    modelo: 'desenvolvimento',
  },
  {
    id: 'adr',
    nome: 'Decisão técnica (ADR)',
    descricao: 'Uma escolha de arquitetura com contexto e consequências',
    icone: 'bandeira',
    cor: 'violet',
    secoes: [
      secao('Contexto', 'O problema'),
      secao('Decisão', 'O que foi escolhido'),
      secao('Alternativas', 'O que foi descartado e por quê'),
      secao('Consequências', 'Custos e o que muda'),
    ],
    escrita: 'revisao',
    revisarDias: null,
    modelo: 'desenvolvimento',
  },
  {
    id: 'bug',
    nome: 'Bug ou incidente',
    descricao: 'Um problema com causa raiz e como evitar de novo',
    icone: 'aviso',
    cor: 'rose',
    secoes: [
      secao('Sintoma', 'O que se viu, com data'),
      secao('Causa raiz', 'Por que aconteceu'),
      secao('Correção', 'O que foi feito (link do PR)'),
      secao('Como evitar', 'Teste, alerta ou regra nova'),
    ],
    escrita: 'livre',
    revisarDias: null,
    modelo: 'desenvolvimento',
  },
  {
    id: 'divida',
    nome: 'Dívida técnica',
    descricao: 'Algo que funciona mal e custa caro, com sugestão',
    icone: 'pilha',
    cor: 'orange',
    secoes: [
      secao('Descrição', 'O que está ruim'),
      secao('Impacto', 'O que isso custa hoje'),
      secao('Sugestão', 'Como resolver'),
      secao('Situação', 'Aberta, em andamento ou resolvida, com link'),
    ],
    escrita: 'livre',
    revisarDias: 90,
    modelo: 'desenvolvimento',
  },
  {
    id: 'runbook',
    nome: 'Runbook',
    descricao: 'Passo a passo operacional: deploy, migração, investigação',
    icone: 'terminal',
    cor: 'ambre',
    secoes: [
      secao('Quando usar', 'A situação'),
      secao('Passo a passo', 'Comandos e conferências, na ordem'),
      secao('Como saber que deu certo', 'O que olhar no fim'),
      secao('Se der errado', 'Como voltar atrás'),
    ],
    escrita: 'revisao',
    revisarDias: 90,
    modelo: 'desenvolvimento',
  },
]

export const MODELOS_CEREBRO: Record<string, { nome: string; descricao: string; tipos: TipoNota[] }> = {
  geral: {
    nome: 'Geral',
    descricao: 'Para qualquer empresa: processos, regras, decisões, clientes, lições e termos',
    tipos: TIPOS_GERAL,
  },
  desenvolvimento: {
    nome: 'Desenvolvimento',
    descricao: 'Para times de software: arquitetura, domínios, integrações, ADRs, bugs, dívidas e runbooks',
    tipos: TIPOS_DEV,
  },
}

export const REGRAS_CEREBRO_PADRAO: RegrasCerebro = {
  tipos: TIPOS_GERAL,
  modelos: ['geral'],
  nuncaGuardar: [],
  lerAntes: true,
  escreverDepois: true,
  orcamento: 6000,
}

export const TIPO_SOLTO: TipoNota = {
  id: 'nota',
  nome: 'Nota',
  descricao: 'Sem tipo',
  icone: 'wiki',
  cor: 'ouro',
  secoes: [],
  escrita: 'revisao',
  revisarDias: null,
  modelo: 'proprio',
}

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
  [/\b(sk|pk|rk)[-_](live|test|proj|ant)?[-_]?[A-Za-z0-9]{16,}/, 'parece uma chave de API'],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}/, 'parece um token do GitHub'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'parece uma chave da AWS'],
  [/\bxox[abpr]-[A-Za-z0-9-]{10,}/, 'parece um token do Slack'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'tem uma chave privada'],
  [/\b(senha|password|passwd|secret)\s*[:=]\s*\S{4,}/i, 'tem uma senha escrita'],
  [/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/, 'tem um CPF'],
  [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, 'parece um token de acesso (JWT)'],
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
      motivos.push('parece um número de cartão')
      break
    }
  }
  const baixo = texto.toLocaleLowerCase('pt-BR')
  for (const p of proibidas) {
    const t = p.trim().toLocaleLowerCase('pt-BR')
    if (t && baixo.includes(t)) motivos.push(`fala de "${p.trim()}", que o time não guarda aqui`)
  }
  return [...new Set(motivos)]
}

export interface SecaoNota {
  titulo: string
  texto: string
}

export function secoesDe(corpo: string): SecaoNota[] {
  const out: SecaoNota[] = []
  let atual: SecaoNota = { titulo: 'Abertura', texto: '' }
  for (const linha of corpo.split('\n')) {
    const m = linha.match(/^##\s+(.+?)\s*$/)
    if (m) {
      if (atual.texto.trim() || atual.titulo !== 'Abertura') out.push(atual)
      atual = { titulo: m[1] ?? '', texto: '' }
    } else atual.texto += `${linha}\n`
  }
  if (atual.texto.trim() || atual.titulo !== 'Abertura') out.push(atual)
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
  const ativas = notas.filter((n) => n.estado !== 'arquivada')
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
    return dias !== null && n.estado === 'ativa' && agora - n.revisadaEm > dias * 86_400_000
  }
  return {
    quebrados,
    semResumo: ativas.filter((n) => n.estado === 'ativa' && !n.resumo.trim()).map((n) => n.id),
    vencidas: ativas.filter(vence).map((n) => n.id),
    orfas: ativas
      .filter((n) => n.estado === 'ativa' && !n.fixada && !entradas.get(n.slug) && !linksDe(n.corpo).length)
      .map((n) => n.id),
    sugeridas: ativas.filter((n) => n.estado === 'sugerida').map((n) => n.id),
    propostas: ativas.filter((n) => n.proposta).map((n) => n.id),
    vazias: ativas
      .filter((n) => n.estado === 'ativa' && secoesDe(n.corpo).every((x) => !x.texto))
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
    `status: ${n.estado === 'ativa' ? 'active' : n.estado === 'sugerida' ? 'draft' : 'deprecated'}`,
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
    caminho: `${semAcento(t.nome).replace(/[^a-z0-9]+/g, '-')}/${n.slug}.md`,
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
    .filter((n) => n.sempre && n.estado === 'ativa')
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
    estado: 'ativa' | 'arquivada'
  }
>
