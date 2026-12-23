export const escuro = {
  moldura: '#0e0e0e',
  fundo: '#1a1a1a',
  superficie: '#222222',
  elevada: '#2a2a2a',
  bolha: '#262626',
  linha: '#2d2d2d',
  linhaCampo: '#737373',
  texto: '#f5f5f5',
  textoSuave: '#a8a8a8',
  textoFraco: '#919191',
  principal: '#f2f2f2',
  sobrePrincipal: '#141414',
  acento: '#2b6de7',
  sobreAcento: '#ffffff',
  atencao: '#f2c94c',
  aoVivo: '#4a95ff',
  pronto: '#34c77b',
  risco: '#ff9f43',
  erro: '#ff5f5f',
  ia: '#a78bfa',
  agendado: '#4cc3d9',
} as const

export const claro = {
  moldura: '#ececec',
  fundo: '#ffffff',
  superficie: '#f5f5f5',
  elevada: '#ececec',
  bolha: '#f1f1f1',
  linha: '#e3e3e3',
  linhaCampo: '#858585',
  texto: '#141414',
  textoSuave: '#575757',
  textoFraco: '#6b6b6b',
  principal: '#141414',
  sobrePrincipal: '#ffffff',
  acento: '#1f6fe5',
  sobreAcento: '#ffffff',
  atencao: '#906000',
  aoVivo: '#1f6fe5',
  pronto: '#1d7a50',
  risco: '#b5560f',
  erro: '#c93b37',
  ia: '#6d4fd6',
  agendado: '#0e7490',
} as const

export const broto = '#f2c94c'

export const coresDeNome = {
  escuro: {
    ouro: '#f2c94c',
    orange: '#ff8a3d',
    rose: '#ff6fa8',
    violet: '#9b7bff',
    bleu: '#4a95ff',
    turquoise: '#2ec4b6',
    vert: '#34c77b',
    ambre: '#ffb547',
    rouge: '#f08a8a',
    brun: '#c9a27e',
    gris: '#b8c2cc',
    creme: '#eef2f6',
    encre: '#8d96a6',
  },
  claro: {
    ouro: '#826409',
    orange: '#b24700',
    rose: '#d00052',
    violet: '#6f40ff',
    bleu: '#0060e8',
    turquoise: '#1c766d',
    vert: '#1f784a',
    ambre: '#995b00',
    rouge: '#955656',
    brun: '#7d644e',
    gris: '#63696e',
    creme: '#646667',
    encre: '#3a4a66',
  },
} as const

export const corBroto = {
  ouro: '#f2c94c',
  bleu: '#7db9ea',
  vert: '#7fd4b4',
  violet: '#b39deb',
  orange: '#f3b48c',
  ambre: '#f0d56a',
  rose: '#ee9dbb',
  turquoise: '#6fc3de',
  rouge: '#f08a8a',
  brun: '#c9a27e',
  gris: '#b8c2cc',
  creme: '#eef2f6',
  encre: '#3a4a66',
} as const

export const corAgente: Readonly<Record<string, string>> = {
  ouro: '#f2c94c',
  orange: '#f0894b',
  rose: '#ee7fa6',
  violet: '#9d80f0',
  bleu: '#68a6ef',
  turquoise: '#4cc9bd',
  vert: '#68c48b',
  ambre: '#e2a64a',
  rouge: '#ec8686',
  brun: '#c49c78',
  gris: '#aab4bf',
  creme: '#d9dee4',
  encre: '#5a6a88',
}

export const notch = {
  cartao: '#141518',
  texto: '#f5f6f8',
  suave: '#8e939c',
  fraco: '#6b7079',
  icone: '#5f646d',
} as const

export const coresDoBroto = [
  'ouro',
  'bleu',
  'vert',
  'violet',
  'orange',
  'ambre',
  'rose',
  'turquoise',
  'rouge',
  'brun',
  'gris',
  'creme',
  'encre',
] as const

export const fontes = {
  texto: "'Inter', system-ui, sans-serif",
  codigo: "'JetBrains Mono', ui-monospace, monospace",
} as const

export const raios = {
  chip: '6px',
  controle: '8px',
  cartao: '12px',
  painel: '16px',
  pilula: '999px',
} as const

export const espacos = [0, 4, 8, 12, 16, 24, 32, 48] as const

export const duracoes = {
  rapido: '120ms',
  normal: '180ms',
  lento: '240ms',
  entra: '240ms',
  sai: '160ms',
  espera: '400ms',
} as const

export const curvas = {
  sai: 'cubic-bezier(0.22, 1, 0.36, 1)',
  idaEVolta: 'cubic-bezier(0.76, 0, 0.24, 1)',
  mola: 'cubic-bezier(0.32, 1.22, 0.42, 1)',
  volta: 'cubic-bezier(0.45, 0, 0.2, 1)',
} as const

export type Papel = keyof typeof escuro
export type CorDoBroto = (typeof coresDoBroto)[number]

export const variavel = (nome: string) => `--${nome.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`

export const coresDoWorkspace = [
  { id: 'azul', nome: 'Azul', hex: '#1f6fe5' },
  { id: 'violeta', nome: 'Violeta', hex: '#7c5cff' },
  { id: 'verde', nome: 'Verde', hex: '#1f9d6b' },
  { id: 'turquesa', nome: 'Turquesa', hex: '#0e9fb0' },
  { id: 'laranja', nome: 'Laranja', hex: '#e8742a' },
  { id: 'rosa', nome: 'Rosa', hex: '#e0457b' },
  { id: 'vermelho', nome: 'Vermelho', hex: '#d64545' },
  { id: 'grafite', nome: 'Grafite', hex: '#4b5563' },
] as const

const canal = (c: number) => {
  const s = c / 255
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}
const rgb = (hex: string): [number, number, number] => {
  const n = Number.parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const luminancia = (hex: string) => {
  const [r, g, b] = rgb(hex)
  return 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b)
}
export function contraste(a: string, b: string) {
  const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p) as [number, number]
  return (x + 0.05) / (y + 0.05)
}

function paraHsl(hex: string): [number, number, number] {
  const [r, g, b] = rgb(hex).map((v) => v / 255) as [number, number, number]
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h / 6, s, l]
}
function deHsl(h: number, s: number, l: number): string {
  const f = (n: number) => {
    const k = (n + h * 12) % 12
    const a = s * Math.min(l, 1 - l)
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
  }
  return `#${[f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, '0')).join('')}`
}

export function acentoDoTema(hex: string | null | undefined, tema: 'claro' | 'escuro') {
  const base = tema === 'claro' ? claro : escuro
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex) || hex.toLowerCase() === coresDoWorkspace[0].hex)
    return { acento: base.acento as string, sobreAcento: base.sobreAcento as string }
  const [h, s, l0] = paraHsl(hex.toLowerCase())
  const passa = (c: string) => contraste(c, base.fundo) >= 4.5 && contraste(c, base.superficie) >= 4.5
  const sobre = (c: string) => ['#ffffff', '#141414'].find((t) => contraste(c, t) >= 4.5) ?? null
  const passo = tema === 'claro' ? -0.01 : 0.01
  let melhor: string | null = null
  for (let l = l0; l >= 0 && l <= 1; l += passo) {
    const c = deHsl(h, s, l)
    if (passa(c) && sobre(c)) {
      melhor = c
      break
    }
  }
  if (!melhor)
    for (let l = l0; l >= 0 && l <= 1; l -= passo) {
      const c = deHsl(h, s, l)
      if (passa(c) && sobre(c)) {
        melhor = c
        break
      }
    }
  if (!melhor) return { acento: base.acento as string, sobreAcento: base.sobreAcento as string }
  return { acento: melhor, sobreAcento: sobre(melhor) as string }
}
