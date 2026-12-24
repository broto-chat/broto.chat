const ECC_BY_BLOCK = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22]
const BLOCK_COUNT = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8]
export const MAXIMUM_VERSION = 12

function rawModules(v: number): number {
  let r = (16 * v + 128) * v + 64
  if (v >= 2) {
    const n = Math.floor(v / 7) + 2
    r -= (25 * n - 10) * n - 55
    if (v >= 7) r -= 36
  }
  return r
}

function dataWords(v: number): number {
  return Math.floor(rawModules(v) / 8) - (ECC_BY_BLOCK[v] as number) * (BLOCK_COUNT[v] as number)
}

function multiply(x: number, y: number): number {
  let z = 0
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d)
    z ^= ((y >>> i) & 1) * x
  }
  return z
}

function divisor(degree: number): number[] {
  const r: number[] = new Array(degree).fill(0)
  r[degree - 1] = 1
  let root = 1
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      r[j] = multiply(r[j] as number, root)
      if (j + 1 < degree) r[j] = (r[j] as number) ^ (r[j + 1] as number)
    }
    root = multiply(root, 2)
  }
  return r
}

function rest(data: number[], div: number[]): number[] {
  const r: number[] = new Array(div.length).fill(0)
  for (const b of data) {
    const f = b ^ (r.shift() as number)
    r.push(0)
    div.forEach((c, i) => {
      r[i] = (r[i] as number) ^ multiply(c, f)
    })
  }
  return r
}

function bytesOf(text: string): number[] {
  return [...new TextEncoder().encode(text)]
}

export function qrMatrix(text: string): boolean[][] {
  const data = bytesOf(text)
  let v = 1
  for (; v <= MAXIMUM_VERSION; v++) {
    const bitsCount = v < 10 ? 8 : 16
    if (4 + bitsCount + data.length * 8 <= dataWords(v) * 8) break
  }
  if (v > MAXIMUM_VERSION) throw new Error('Text too large for the QR.')

  const bits: number[] = []
  const put = (value: number, n: number) => {
    for (let i = n - 1; i >= 0; i--) bits.push((value >>> i) & 1)
  }
  put(0b0100, 4)
  put(data.length, v < 10 ? 8 : 16)
  for (const b of data) put(b, 8)
  const capacity = dataWords(v) * 8
  put(0, Math.min(4, capacity - bits.length))
  while (bits.length % 8) bits.push(0)
  for (let pad = 0xec; bits.length < capacity; pad ^= 0xec ^ 0x11) put(pad, 8)
  const words: number[] = []
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0
    for (let j = 0; j < 8; j++) b = (b << 1) | (bits[i + j] as number)
    words.push(b)
  }

  const nb = BLOCK_COUNT[v] as number
  const ecc = ECC_BY_BLOCK[v] as number
  const raw = Math.floor(rawModules(v) / 8)
  const short = nb - (raw % nb)
  const shortTam = Math.floor(raw / nb)
  const div = divisor(ecc)
  const blocks: number[][] = []
  for (let i = 0, k = 0; i < nb; i++) {
    const n = shortTam - ecc + (i < short ? 0 : 1)
    const d = words.slice(k, k + n)
    k += n
    const e = rest(d, div)
    if (i < short) d.push(0)
    blocks.push(d.concat(e))
  }
  const everything: number[] = []
  for (let column = 0; column < (blocks[0] as number[]).length; column++) {
    blocks.forEach((b, i) => {
      if (column !== shortTam - ecc || i >= short) everything.push(b[column] as number)
    })
  }

  const tam = v * 4 + 17
  const mod: boolean[][] = Array.from({ length: tam }, () => new Array<boolean>(tam).fill(false))
  const fixed: boolean[][] = Array.from({ length: tam }, () => new Array<boolean>(tam).fill(false))
  const putFixed = (x: number, y: number, dark: boolean) => {
    if (x < 0 || y < 0 || x >= tam || y >= tam) return
    ;(mod[y] as boolean[])[x] = dark
    ;(fixed[y] as boolean[])[x] = true
  }
  for (let i = 0; i < tam; i++) {
    putFixed(6, i, i % 2 === 0)
    putFixed(i, 6, i % 2 === 0)
  }
  for (const [cx, cy] of [
    [3, 3],
    [tam - 4, 3],
    [3, tam - 4],
  ] as const)
    for (let dy = -4; dy <= 4; dy++)
      for (let dx = -4; dx <= 4; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dy))
        putFixed(cx + dx, cy + dy, d !== 2 && d !== 4)
      }
  const nAlin = v === 1 ? 0 : Math.floor(v / 7) + 2
  const step = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (nAlin * 2 - 2)) * 2
  const pos = nAlin === 0 ? [] : [6]
  for (let p = tam - 7; pos.length < nAlin; p -= step) pos.splice(1, 0, p)
  for (let i = 0; i < pos.length; i++)
    for (let j = 0; j < pos.length; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === pos.length - 1) || (i === pos.length - 1 && j === 0))
        continue
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++)
          putFixed(
            (pos[i] as number) + dx,
            (pos[j] as number) + dy,
            Math.max(Math.abs(dx), Math.abs(dy)) !== 1,
          )
    }
  const format = (mask: number) => {
    const d = mask
    let r = d
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537)
    const f = ((d << 10) | r) ^ 0x5412
    const b = (i: number) => ((f >>> i) & 1) !== 0
    for (let i = 0; i <= 5; i++) putFixed(8, i, b(i))
    putFixed(8, 7, b(6))
    putFixed(8, 8, b(7))
    putFixed(7, 8, b(8))
    for (let i = 9; i < 15; i++) putFixed(14 - i, 8, b(i))
    for (let i = 0; i < 8; i++) putFixed(tam - 1 - i, 8, b(i))
    for (let i = 8; i < 15; i++) putFixed(8, tam - 15 + i, b(i))
    putFixed(8, tam - 8, true)
  }
  format(0)
  if (v >= 7) {
    let r = v
    for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25)
    const f = (v << 12) | r
    for (let i = 0; i < 18; i++) {
      const a = tam - 11 + (i % 3)
      const b = Math.floor(i / 3)
      const dark = ((f >>> i) & 1) !== 0
      putFixed(a, b, dark)
      putFixed(b, a, dark)
    }
  }

  let i = 0
  for (let dir = tam - 1; dir >= 1; dir -= 2) {
    if (dir === 6) dir = 5
    for (let vert = 0; vert < tam; vert++)
      for (let j = 0; j < 2; j++) {
        const x = dir - j
        const boot = ((dir + 1) & 2) === 0
        const y = boot ? tam - 1 - vert : vert
        if (!(fixed[y] as boolean[])[x] && i < everything.length * 8) {
          ;(mod[y] as boolean[])[x] = (((everything[i >>> 3] as number) >>> (7 - (i & 7))) & 1) !== 0
          i++
        }
      }
  }

  const apply = (m: number) => {
    for (let y = 0; y < tam; y++)
      for (let x = 0; x < tam; x++) {
        const invert =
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
        if (invert && !(fixed[y] as boolean[])[x]) (mod[y] as boolean[])[x] = !(mod[y] as boolean[])[x]
      }
  }
  let best = 0
  let smaller = Number.POSITIVE_INFINITY
  for (let m = 0; m < 8; m++) {
    apply(m)
    format(m)
    const p = penalty(mod)
    if (p < smaller) {
      smaller = p
      best = m
    }
    apply(m)
  }
  apply(best)
  format(best)
  return mod
}

function penalty(mod: boolean[][]): number {
  const n = mod.length
  const at = (x: number, y: number) => (mod[y] as boolean[])[x] as boolean
  let p = 0
  let dark = 0
  for (let a = 0; a < n; a++) {
    for (const horizontal of [true, false]) {
      let race = 0
      let lastOne = false
      let hist = 0
      for (let b = 0; b < n; b++) {
        const c = horizontal ? at(b, a) : at(a, b)
        if (c) dark += horizontal ? 1 : 0
        if (b > 0 && c === lastOne) {
          race++
          if (race === 5) p += 3
          else if (race > 5) p++
        } else race = 1
        lastOne = c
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
  p += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10
  return p
}
