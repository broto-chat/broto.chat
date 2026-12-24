import { createHash, type Hash } from 'node:crypto'

const SPACES = new Set([0x20, 0x09, 0x0a, 0x0b, 0x0c, 0x0d])

const withoutSpaces = (line: Buffer) => Buffer.from(line.filter((b) => !SPACES.has(b)))

const start = (line: Buffer, prefix: string) =>
  line.length >= prefix.length && line.subarray(0, prefix.length).toString('latin1') === prefix

const isLetter = (b: number | undefined) =>
  b !== undefined && ((b >= 0x41 && b <= 0x5a) || (b >= 0x61 && b <= 0x7a))

function linesOf(diff: Buffer): Buffer[] {
  const lines: Buffer[] = []
  let startOffset = 0
  for (let i = 0; i < diff.length; i++)
    if (diff[i] === 0x0a) {
      lines.push(diff.subarray(startOffset, i + 1))
      startOffset = i + 1
    }
  if (startOffset < diff.length) lines.push(diff.subarray(startOffset))
  return lines
}

function snippetHeader(line: string): { antes: number; depois: number } {
  const m = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))?/.exec(line)
  if (!m) return { antes: 0, depois: 0 }
  return { antes: m[1] === undefined ? 1 : Number(m[1]), depois: m[2] === undefined ? 1 : Number(m[2]) }
}

export function patchId(diff: string | Buffer): string | null {
  const input = typeof diff === 'string' ? Buffer.from(diff) : diff
  const sum = new Uint8Array(20)
  let hash: Hash = createHash('sha1')
  const close = () => {
    const h = hash.digest()
    hash = createHash('sha1')
    let goes = 0
    for (let i = 0; i < 20; i++) {
      goes += (sum[i] ?? 0) + (h[i] ?? 0)
      sum[i] = goes & 0xff
      goes >>= 8
    }
  }
  let size = 0
  let before = -1
  let after = -1
  let binary = false
  let objBefore = ''
  let objAfter = ''
  for (const line of linesOf(input)) {
    if (start(line, '\\ ') && line.length > 12) continue
    if (!size && !start(line, 'diff ')) continue
    if (before === -1) {
      if (start(line, 'GIT binary patch') || start(line, 'Binary files')) {
        binary = true
        before = 0
        hash.update(objBefore)
        hash.update(objAfter)
        close()
        continue
      }
      if (start(line, 'index ')) {
        const text = line.toString('latin1')
        const point = text.indexOf('..')
        if (point >= 0) {
          const space = text.indexOf(' ', point)
          const end = space >= 0 ? space : text.length - 1
          objBefore = text.slice(6, point)
          objAfter = text.slice(point + 2, end)
        }
        continue
      }
      if (start(line, '--- ')) {
        before = 1
        after = 1
      } else if (!isLetter(line[0])) break
    }
    if (binary) {
      if (start(line, 'diff ')) {
        binary = false
        before = -1
      }
      continue
    }
    if (before === 0 && after === 0) {
      if (start(line, '@@ -')) {
        const t = snippetHeader(line.toString('latin1'))
        before = t.antes
        after = t.depois
        continue
      }
      if (!start(line, 'diff ')) break
      close()
      before = -1
      after = -1
    }
    const first = line[0]
    if (first === 0x2d || first === 0x20) before--
    if (first === 0x2b || first === 0x20) after--
    const clear = withoutSpaces(line)
    size += clear.length
    hash.update(clear)
  }
  if (!size) return null
  close()
  return Buffer.from(sum).toString('hex')
}
