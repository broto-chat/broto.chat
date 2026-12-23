import { type AlvoPiloto, problemasNoAlvo } from './contrato'

export const MEDIDAS_DESEMPENHO = [
  'abertura-ms',
  'digitacao-ms',
  'memoria-js-bytes',
  'bundle-bytes',
  'bundle-gzip-bytes',
] as const

export type MedidaDesempenho = (typeof MEDIDAS_DESEMPENHO)[number]

export type Medidas = Record<MedidaDesempenho, number>

export interface ReferenciaDesempenho {
  referencia: number
  folga: number
}

export interface AmbienteDesempenho {
  aviso?: boolean
  medidas: Partial<Record<MedidaDesempenho, ReferenciaDesempenho>>
}

export interface CatracaDesempenho {
  versao: 1
  rodadas: number
  abertura: { rota: string; pronta: AlvoPiloto }
  conversaLonga: { rota: string; campo: AlvoPiloto; teclas: number }
  bundle: { construir: string; pasta: string }
  medidas: Record<MedidaDesempenho, ReferenciaDesempenho>
  ambientes?: Record<string, AmbienteDesempenho>
}

export interface Comparacao {
  medida: MedidaDesempenho
  referencia: number
  medido: number
  limite: number
  piorou: boolean
  melhorou: boolean
}

const ehTexto = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0
const ehPositivo = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0

export function mediana(valores: number[]): number {
  const v = valores.filter((x) => Number.isFinite(x)).sort((a, b) => a - b)
  if (!v.length) return Number.NaN
  const meio = Math.floor(v.length / 2)
  return v.length % 2 ? (v[meio] as number) : ((v[meio - 1] as number) + (v[meio] as number)) / 2
}

export function variacao(valores: number[]): { min: number; max: number; espalhamento: number } {
  const v = valores.filter((x) => Number.isFinite(x))
  if (!v.length) return { min: Number.NaN, max: Number.NaN, espalhamento: Number.NaN }
  const min = Math.min(...v)
  const max = Math.max(...v)
  const m = mediana(v)
  return { min, max, espalhamento: m > 0 ? (max - min) / m : 0 }
}

export function validaCatracaDesempenho(
  bruto: unknown,
): { ok: true; catraca: CatracaDesempenho } | { ok: false; erros: string[] } {
  const erros: string[] = []
  const b = (bruto ?? {}) as Record<string, unknown>
  if (b.versao !== 1) erros.push('versao must be 1')
  if (!(Number.isInteger(b.rodadas) && (b.rodadas as number) >= 1))
    erros.push('rodadas is an integer from 1 up')
  const abertura = (b.abertura ?? {}) as Record<string, unknown>
  if (!ehTexto(abertura.rota) || !abertura.rota.startsWith('/')) erros.push('abertura.rota starts with /')
  erros.push(...problemasNoAlvo(abertura.pronta, 'abertura.pronta'))
  const conversa = (b.conversaLonga ?? {}) as Record<string, unknown>
  if (!ehTexto(conversa.rota) || !conversa.rota.startsWith('/'))
    erros.push('conversaLonga.rota starts with /')
  erros.push(...problemasNoAlvo(conversa.campo, 'conversaLonga.campo'))
  if (!(Number.isInteger(conversa.teclas) && (conversa.teclas as number) >= 5))
    erros.push('conversaLonga.teclas is an integer from 5 up')
  const bundle = (b.bundle ?? {}) as Record<string, unknown>
  if (!ehTexto(bundle.construir)) erros.push('bundle.construir needs the command that builds the app')
  if (!ehTexto(bundle.pasta)) erros.push('bundle.pasta needs the folder with the built files')
  erros.push(...problemasNasMedidas(b.medidas, 'medidas', true))
  if (b.ambientes !== undefined) {
    if (typeof b.ambientes !== 'object' || b.ambientes === null || Array.isArray(b.ambientes))
      erros.push('ambientes is an object with one environment per name')
    else
      for (const [nome, bruto] of Object.entries(b.ambientes as Record<string, unknown>)) {
        const a = (bruto ?? {}) as Record<string, unknown>
        if (!/^[a-z][a-z0-9-]*$/.test(nome)) erros.push(`ambientes.${nome}: lowercase name, like ci`)
        if (a.aviso !== undefined && typeof a.aviso !== 'boolean')
          erros.push(`ambientes.${nome}.aviso is true or false`)
        erros.push(...problemasNasMedidas(a.medidas, `ambientes.${nome}.medidas`, false))
      }
  }
  if (erros.length) return { ok: false, erros }
  return { ok: true, catraca: b as unknown as CatracaDesempenho }
}

function problemasNasMedidas(bruto: unknown, onde: string, todas: boolean): string[] {
  const erros: string[] = []
  const medidas = (bruto ?? {}) as Record<string, unknown>
  for (const id of MEDIDAS_DESEMPENHO) {
    if (!todas && medidas[id] === undefined) continue
    const m = (medidas[id] ?? {}) as Record<string, unknown>
    if (!ehPositivo(m.referencia)) erros.push(`${onde}.${id}.referencia must be a positive number`)
    if (!(typeof m.folga === 'number' && m.folga >= 0 && m.folga <= 1))
      erros.push(`${onde}.${id}.folga is a fraction from 0 to 1`)
  }
  for (const id of Object.keys(medidas))
    if (!(MEDIDAS_DESEMPENHO as readonly string[]).includes(id)) erros.push(`${onde}.${id}: unknown measure`)
  return erros
}

export function catracaDoAmbiente(
  catraca: CatracaDesempenho,
  ambiente: string | undefined,
): { catraca: CatracaDesempenho; aviso: boolean } {
  if (!ambiente) return { catraca, aviso: false }
  const a = catraca.ambientes?.[ambiente]
  if (!a)
    throw new Error(
      `ambiente ${ambiente} fora de broto.desempenho.json; os que existem: ${Object.keys(catraca.ambientes ?? {}).join(', ') || 'nenhum'}`,
    )
  return { catraca: { ...catraca, medidas: { ...catraca.medidas, ...a.medidas } }, aviso: !!a.aviso }
}

export function desceNoAmbiente(
  catraca: CatracaDesempenho,
  ambiente: string | undefined,
  medidas: Partial<Medidas>,
): CatracaDesempenho {
  const a = ambiente ? catraca.ambientes?.[ambiente] : undefined
  if (!ambiente || !a) return desceDesempenho(catraca, medidas)
  const proprias = Object.keys(a.medidas) as MedidaDesempenho[]
  const desceAqui = Object.fromEntries(proprias.flatMap((m) => (m in medidas ? [[m, medidas[m]]] : [])))
  const resto = Object.fromEntries(
    Object.entries(medidas).filter(([m]) => !proprias.includes(m as MedidaDesempenho)),
  )
  const efetiva = catracaDoAmbiente(catraca, ambiente).catraca
  const descida = desceDesempenho(efetiva, desceAqui)
  const novas = Object.fromEntries(proprias.map((m) => [m, descida.medidas[m]]))
  const raiz = desceDesempenho(catraca, resto)
  return { ...raiz, ambientes: { ...catraca.ambientes, [ambiente]: { ...a, medidas: novas } } }
}

export const limiteDaMedida = (r: ReferenciaDesempenho) => r.referencia * (1 + r.folga)

export function comparaDesempenho(catraca: CatracaDesempenho, medidas: Partial<Medidas>): Comparacao[] {
  return MEDIDAS_DESEMPENHO.flatMap((medida) => {
    const medido = medidas[medida]
    if (medido === undefined || !Number.isFinite(medido)) return []
    const r = catraca.medidas[medida]
    const limite = limiteDaMedida(r)
    return [
      {
        medida,
        referencia: r.referencia,
        medido,
        limite,
        piorou: medido > limite,
        melhorou: medido < r.referencia,
      },
    ]
  })
}

export function desceDesempenho(catraca: CatracaDesempenho, medidas: Partial<Medidas>): CatracaDesempenho {
  const novas = { ...catraca.medidas }
  for (const c of comparaDesempenho(catraca, medidas))
    if (c.melhorou) novas[c.medida] = { ...novas[c.medida], referencia: arredonda(c.medida, c.medido) }
  return { ...catraca, medidas: novas }
}

export const arredonda = (medida: MedidaDesempenho, valor: number) =>
  medida.endsWith('-ms') ? Math.round(valor * 100) / 100 : Math.round(valor)
