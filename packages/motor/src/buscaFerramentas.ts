import type { DefinicaoFerramenta, Turno } from './historico'

export const BUSCAR_FERRAMENTAS = 'buscar_ferramentas'

export const LIMITE_PADRAO = 60

export const LIMITE_CARACTERES_PADRAO = 100_000

export const USAR_FERRAMENTA = 'usar_ferramenta'

const MAX_ESQUEMA = 1500

export const MAX_CONSULTA = 500
export const MAX_TERMOS = 20

interface Item {
  nome: string
  grupo: string
  descricao: string
  parametros: Record<string, unknown>
}

export function separa<T extends Item>(
  kit: T[],
  limite = LIMITE_PADRAO,
  limiteCaracteres = LIMITE_CARACTERES_PADRAO,
): { carregadas: T[]; adiadas: T[] } {
  if (limite <= 0) return { carregadas: kit, adiadas: [] }
  if (kit.length <= limite && tamanhoDaLista(kit) <= limiteCaracteres) return { carregadas: kit, adiadas: [] }
  const carregadas: T[] = []
  const adiadas: T[] = []
  for (const f of kit) (f.grupo.startsWith('app:') ? adiadas : carregadas).push(f)
  return { carregadas, adiadas }
}

export const definicaoBusca = (total: number): DefinicaoFerramenta => ({
  nome: BUSCAR_FERRAMENTAS,
  descricao: `Acha ferramentas de apps conectados que não estão na sua lista (${total} disponíveis). Descreva o que quer fazer, com palavras do app ou da ação (ex.: "abrir issue no GitHub"). As achadas ficam liberadas pelo resto da tarefa.`,
  parametros: {
    type: 'object',
    properties: {
      consulta: { type: 'string', description: 'o que você quer fazer, em poucas palavras' },
      limite: { type: 'number', description: 'quantas devolver (padrão 5, no máximo 20)' },
    },
    required: ['consulta'],
  },
})

export function textoDoIndice(linhas: string[]): string {
  if (!linhas.length) return ''
  return [
    '## Apps conectados',
    `As ferramentas destes apps não estão na sua lista: ache com ${BUSCAR_FERRAMENTAS}, descrevendo o que quer fazer. Antes de dizer que não tem como usar um deles, busque.`,
    ...linhas,
  ].join('\n')
}

export const definicaoUsar = (): DefinicaoFerramenta => ({
  nome: USAR_FERRAMENTA,
  descricao: `Chama uma ferramenta de app achada por ${BUSCAR_FERRAMENTAS}. Passe o nome exato que a busca devolveu e os argumentos no esquema dela.`,
  parametros: {
    type: 'object',
    properties: {
      nome: { type: 'string', description: 'o nome exato da ferramenta, como a busca devolveu' },
      argumentos: { type: 'object', description: 'os argumentos, no esquema que a busca mostrou' },
    },
    required: ['nome'],
  },
})

const normaliza = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

function palavrasDeNomeOuTexto(s: string): string[] {
  return normaliza(s.replace(/([a-z])([A-Z])/g, '$1 $2'))
    .split(/[^a-z0-9]+/)
    .filter((p) => p.length > 1)
}

function prefixoOuMesmoRadical(a: string, b: string) {
  if (a.length < 3 || b.length < 3) return false
  if (a.startsWith(b) || b.startsWith(a)) return true
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  return i >= 5
}

function textoDosParametros(p: Record<string, unknown>): string {
  const props = (p.properties ?? {}) as Record<string, { description?: unknown }>
  return Object.entries(props)
    .map(([k, v]) => `${k} ${typeof v?.description === 'string' ? v.description : ''}`)
    .join(' ')
}

export function busca<T extends Item>(consulta: string, catalogo: T[], max = 5): T[] {
  const termos = [...new Set(palavrasDeNomeOuTexto(consulta.slice(0, MAX_CONSULTA)))].slice(0, MAX_TERMOS)
  if (!termos.length || !catalogo.length) return []
  const docs = catalogo.map((f) => {
    const nome = palavrasDeNomeOuTexto(f.nome)
    const toks = [
      ...nome,
      ...nome,
      ...nome,
      ...palavrasDeNomeOuTexto(f.descricao),
      ...palavrasDeNomeOuTexto(textoDosParametros(f.parametros)),
    ]
    const tf = new Map<string, number>()
    for (const t of toks) tf.set(t, (tf.get(t) ?? 0) + 1)
    return { f, tf, tam: toks.length }
  })
  const media = docs.reduce((s, d) => s + d.tam, 0) / docs.length
  const n = docs.length
  const k1 = 1.2
  const b = 0.75
  const idf = new Map(
    termos.map((t) => {
      const df = docs.filter(
        (d) => d.tf.has(t) || [...d.tf.keys()].some((k) => prefixoOuMesmoRadical(t, k)),
      ).length
      return [t, Math.log(1 + (n - df + 0.5) / (df + 0.5))]
    }),
  )
  const pontos = docs.map((d) => {
    let s = 0
    for (const t of termos) {
      let freq = d.tf.get(t) ?? 0
      if (!freq) for (const [k, v] of d.tf) if (prefixoOuMesmoRadical(t, k)) freq += v / 2
      if (!freq) continue
      s += (idf.get(t) ?? 0) * ((freq * (k1 + 1)) / (freq + k1 * (1 - b + (b * d.tam) / media)))
    }
    return { f: d.f, s }
  })
  return pontos
    .filter((p) => p.s > 0)
    .sort((a, z) => z.s - a.s)
    .slice(0, Math.max(1, Math.min(20, Math.floor(max) || 5)))
    .map((p) => p.f)
}

export function registroDaBusca(
  consulta: string,
  achadas: Pick<Item, 'nome' | 'grupo'>[],
  appDe: (grupo: string) => string,
): { consulta: string; liberadas: { nome: string; app: string }[] } {
  return {
    consulta: consulta.slice(0, MAX_CONSULTA),
    liberadas: achadas.map((f) => ({ nome: f.nome, app: appDe(f.grupo) })),
  }
}

export function textoDaBusca(
  achadas: Item[],
  o: { porDespachante?: boolean; usoDoApp?: (grupo: string) => string | undefined } = {},
): string {
  if (!achadas.length)
    return 'Nenhuma ferramenta achada. Tente outras palavras (o nome do app ou a ação em inglês).'
  if (!o.porDespachante)
    return `Liberei ${achadas.length} ferramenta(s); já pode chamar:\n${achadas
      .map((f) => `- ${f.nome}: ${f.descricao.slice(0, 200)}`)
      .join('\n')}`
  const grupos = [...new Set(achadas.map((f) => f.grupo))]
  const usos = grupos.flatMap((g) => {
    const uso = o.usoDoApp?.(g)
    return uso ? [`Como usar: ${uso}`] : []
  })
  const linhas = achadas.map(
    (f) =>
      `- ${f.nome}: ${f.descricao.slice(0, 300)}\n  esquema: ${JSON.stringify(f.parametros).slice(0, MAX_ESQUEMA)}`,
  )
  return [
    `Achei ${achadas.length} ferramenta(s). Chame com ${USAR_FERRAMENTA}, passando o nome e os argumentos:`,
    ...linhas,
    ...usos,
  ].join('\n')
}

export function liberadasDe(historico: Turno[]): Set<string> {
  const s = new Set<string>()
  for (const t of historico)
    if (t.papel === 'ferramenta')
      for (const r of t.resultados)
        if (r.nome === BUSCAR_FERRAMENTAS) for (const n of r.referencias ?? []) s.add(n)
  return s
}

export function semReferenciasOrfas(historico: Turno[], nomes: Set<string>): Turno[] {
  let mudou = false
  const saida = historico.map((t) => {
    if (t.papel !== 'ferramenta' || !t.resultados.some((r) => r.referencias?.some((n) => !nomes.has(n))))
      return t
    mudou = true
    return {
      ...t,
      resultados: t.resultados.map((r) => {
        if (!r.referencias?.some((n) => !nomes.has(n))) return r
        const { referencias, ...resto } = r
        const ficam = referencias.filter((n) => nomes.has(n))
        return ficam.length ? { ...resto, referencias: ficam } : resto
      }),
    }
  })
  return mudou ? saida : historico
}

export const tamanhoDaLista = (lista: Pick<DefinicaoFerramenta, 'nome' | 'descricao' | 'parametros'>[]) =>
  lista.reduce((s, f) => s + f.nome.length + f.descricao.length + JSON.stringify(f.parametros).length, 0)
