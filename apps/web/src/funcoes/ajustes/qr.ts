const ECC_POR_BLOCO = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22]
const NUM_BLOCOS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8]
export const VERSAO_MAXIMA = 12

function modulosBrutos(v: number): number {
  let r = (16 * v + 128) * v + 64
  if (v >= 2) {
    const n = Math.floor(v / 7) + 2
    r -= (25 * n - 10) * n - 55
    if (v >= 7) r -= 36
  }
  return r
}

function palavrasDeDados(v: number): number {
  return Math.floor(modulosBrutos(v) / 8) - (ECC_POR_BLOCO[v] as number) * (NUM_BLOCOS[v] as number)
}

function multiplica(x: number, y: number): number {
  let z = 0
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d)
    z ^= ((y >>> i) & 1) * x
  }
  return z
}

function divisor(grau: number): number[] {
  const r: number[] = new Array(grau).fill(0)
  r[grau - 1] = 1
  let raiz = 1
  for (let i = 0; i < grau; i++) {
    for (let j = 0; j < grau; j++) {
      r[j] = multiplica(r[j] as number, raiz)
      if (j + 1 < grau) r[j] = (r[j] as number) ^ (r[j + 1] as number)
    }
    raiz = multiplica(raiz, 2)
  }
  return r
}

function resto(dados: number[], div: number[]): number[] {
  const r: number[] = new Array(div.length).fill(0)
  for (const b of dados) {
    const f = b ^ (r.shift() as number)
    r.push(0)
    div.forEach((c, i) => {
      r[i] = (r[i] as number) ^ multiplica(c, f)
    })
  }
  return r
}

function bytesDe(texto: string): number[] {
  return [...new TextEncoder().encode(texto)]
}

export function matrizQr(texto: string): boolean[][] {
  const dados = bytesDe(texto)
  let v = 1
  for (; v <= VERSAO_MAXIMA; v++) {
    const bitsContagem = v < 10 ? 8 : 16
    if (4 + bitsContagem + dados.length * 8 <= palavrasDeDados(v) * 8) break
  }
  if (v > VERSAO_MAXIMA) throw new Error('Text too large for the QR.')

  const bits: number[] = []
  const poe = (valor: number, n: number) => {
    for (let i = n - 1; i >= 0; i--) bits.push((valor >>> i) & 1)
  }
  poe(0b0100, 4)
  poe(dados.length, v < 10 ? 8 : 16)
  for (const b of dados) poe(b, 8)
  const capacidade = palavrasDeDados(v) * 8
  poe(0, Math.min(4, capacidade - bits.length))
  while (bits.length % 8) bits.push(0)
  for (let pad = 0xec; bits.length < capacidade; pad ^= 0xec ^ 0x11) poe(pad, 8)
  const palavras: number[] = []
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0
    for (let j = 0; j < 8; j++) b = (b << 1) | (bits[i + j] as number)
    palavras.push(b)
  }

  const nb = NUM_BLOCOS[v] as number
  const ecc = ECC_POR_BLOCO[v] as number
  const brutas = Math.floor(modulosBrutos(v) / 8)
  const curtos = nb - (brutas % nb)
  const tamCurto = Math.floor(brutas / nb)
  const div = divisor(ecc)
  const blocos: number[][] = []
  for (let i = 0, k = 0; i < nb; i++) {
    const n = tamCurto - ecc + (i < curtos ? 0 : 1)
    const d = palavras.slice(k, k + n)
    k += n
    const e = resto(d, div)
    if (i < curtos) d.push(0)
    blocos.push(d.concat(e))
  }
  const tudo: number[] = []
  for (let col = 0; col < (blocos[0] as number[]).length; col++) {
    blocos.forEach((b, i) => {
      if (col !== tamCurto - ecc || i >= curtos) tudo.push(b[col] as number)
    })
  }

  const tam = v * 4 + 17
  const mod: boolean[][] = Array.from({ length: tam }, () => new Array<boolean>(tam).fill(false))
  const fixo: boolean[][] = Array.from({ length: tam }, () => new Array<boolean>(tam).fill(false))
  const poeFixo = (x: number, y: number, escuro: boolean) => {
    if (x < 0 || y < 0 || x >= tam || y >= tam) return
    ;(mod[y] as boolean[])[x] = escuro
    ;(fixo[y] as boolean[])[x] = true
  }
  for (let i = 0; i < tam; i++) {
    poeFixo(6, i, i % 2 === 0)
    poeFixo(i, 6, i % 2 === 0)
  }
  for (const [cx, cy] of [
    [3, 3],
    [tam - 4, 3],
    [3, tam - 4],
  ] as const)
    for (let dy = -4; dy <= 4; dy++)
      for (let dx = -4; dx <= 4; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dy))
        poeFixo(cx + dx, cy + dy, d !== 2 && d !== 4)
      }
  const nAlin = v === 1 ? 0 : Math.floor(v / 7) + 2
  const passo = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (nAlin * 2 - 2)) * 2
  const pos = nAlin === 0 ? [] : [6]
  for (let p = tam - 7; pos.length < nAlin; p -= passo) pos.splice(1, 0, p)
  for (let i = 0; i < pos.length; i++)
    for (let j = 0; j < pos.length; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === pos.length - 1) || (i === pos.length - 1 && j === 0))
        continue
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++)
          poeFixo(
            (pos[i] as number) + dx,
            (pos[j] as number) + dy,
            Math.max(Math.abs(dx), Math.abs(dy)) !== 1,
          )
    }
  const formato = (mascara: number) => {
    const d = mascara
    let r = d
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537)
    const f = ((d << 10) | r) ^ 0x5412
    const b = (i: number) => ((f >>> i) & 1) !== 0
    for (let i = 0; i <= 5; i++) poeFixo(8, i, b(i))
    poeFixo(8, 7, b(6))
    poeFixo(8, 8, b(7))
    poeFixo(7, 8, b(8))
    for (let i = 9; i < 15; i++) poeFixo(14 - i, 8, b(i))
    for (let i = 0; i < 8; i++) poeFixo(tam - 1 - i, 8, b(i))
    for (let i = 8; i < 15; i++) poeFixo(8, tam - 15 + i, b(i))
    poeFixo(8, tam - 8, true)
  }
  formato(0)
  if (v >= 7) {
    let r = v
    for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25)
    const f = (v << 12) | r
    for (let i = 0; i < 18; i++) {
      const a = tam - 11 + (i % 3)
      const b = Math.floor(i / 3)
      const escuro = ((f >>> i) & 1) !== 0
      poeFixo(a, b, escuro)
      poeFixo(b, a, escuro)
    }
  }

  let i = 0
  for (let dir = tam - 1; dir >= 1; dir -= 2) {
    if (dir === 6) dir = 5
    for (let vert = 0; vert < tam; vert++)
      for (let j = 0; j < 2; j++) {
        const x = dir - j
        const sobe = ((dir + 1) & 2) === 0
        const y = sobe ? tam - 1 - vert : vert
        if (!(fixo[y] as boolean[])[x] && i < tudo.length * 8) {
          ;(mod[y] as boolean[])[x] = (((tudo[i >>> 3] as number) >>> (7 - (i & 7))) & 1) !== 0
          i++
        }
      }
  }

  const aplica = (m: number) => {
    for (let y = 0; y < tam; y++)
      for (let x = 0; x < tam; x++) {
        const inverte =
          m === 0
            ? (x + y) % 2 === 0
            : m === 1
              ? y % 2 === 0
              : m === 2
                ? x % 3 === 0
                : m === 3
                  ? (x + y) % 3 === 0
                  : m === 4
                    ? (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0
                    : m === 5
                      ? ((x * y) % 2) + ((x * y) % 3) === 0
                      : m === 6
                        ? (((x * y) % 2) + ((x * y) % 3)) % 2 === 0
                        : (((x + y) % 2) + ((x * y) % 3)) % 2 === 0
        if (inverte && !(fixo[y] as boolean[])[x]) (mod[y] as boolean[])[x] = !(mod[y] as boolean[])[x]
      }
  }
  let melhor = 0
  let menor = Number.POSITIVE_INFINITY
  for (let m = 0; m < 8; m++) {
    aplica(m)
    formato(m)
    const p = penalidade(mod)
    if (p < menor) {
      menor = p
      melhor = m
    }
    aplica(m)
  }
  aplica(melhor)
  formato(melhor)
  return mod
}

function penalidade(mod: boolean[][]): number {
  const n = mod.length
  const at = (x: number, y: number) => (mod[y] as boolean[])[x] as boolean
  let p = 0
  let escuros = 0
  for (let a = 0; a < n; a++) {
    for (const horizontal of [true, false]) {
      let corrida = 0
      let ultima = false
      let hist = 0
      for (let b = 0; b < n; b++) {
        const c = horizontal ? at(b, a) : at(a, b)
        if (c) escuros += horizontal ? 1 : 0
        if (b > 0 && c === ultima) {
          corrida++
          if (corrida === 5) p += 3
          else if (corrida > 5) p++
        } else corrida = 1
        ultima = c
        hist = ((hist << 1) | (c ? 1 : 0)) & 0x7ff
        if (b >= 10 && (hist === 0b10111010000 || hist === 0b00001011101)) p += 40
      }
    }
  }
  for (let y = 0; y < n - 1; y++)
    for (let x = 0; x < n - 1; x++) {
      const c = at(x, y)
      if (c === at(x + 1, y) && c === at(x, y + 1) && c === at(x + 1, y + 1)) p += 3
    }
  const total = n * n
  p += (Math.ceil(Math.abs(escuros * 20 - total * 10) / total) - 1) * 10
  return p
}
