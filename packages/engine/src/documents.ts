import { extname } from 'node:path'
import { BINARY_FORMATS, readableSize } from '@broto/types'
import { unzipSync } from 'fflate'

const MAX_DOCUMENT = 25 * 1024 * 1024
const MAX_UNPACKED = 50 * 1024 * 1024
const MAX_PAGES = 300
const MAX_LISTED = 500
const MAX_COLUMNS = 256
const MAX_TEXT = 2_000_000
const NO_READER = new Set(['odt', 'ods', 'odp', 'epub', 'doc', 'xls', 'ppt'])

type Entries = Record<string, Uint8Array>

class Output {
  private parts: string[] = []
  private size = 0
  full = false

  get room() {
    return MAX_TEXT - this.size
  }

  add(piece: string) {
    if (this.full) return
    const fits = piece.length <= this.room
    const part = fits ? piece : piece.slice(0, this.room)
    this.full = !fits
    this.parts.push(part)
    this.size += part.length
  }

  trimEnd() {
    while (this.parts.length) {
      const last = this.parts.pop() as string
      const trimmed = last.trimEnd()
      this.size -= last.length - trimmed.length
      if (!trimmed) continue
      this.parts.push(trimmed)
      return
    }
  }

  text(header: string) {
    this.trimEnd()
    const cut = this.full ? '\n[cut here: the document has more text than can be read at once]' : ''
    return `${header}\n${this.parts.join('')}${cut}`
  }
}

export const cannotRead = (path: string, length: number, why: string) =>
  `Cannot read ${path} (${readableSize(length, 'en')}): ${why}`

export const isDocument = (path: string, data: Buffer) =>
  isPdfData(data) ||
  isZipData(data) ||
  ['pdf', 'docx', 'xlsx', 'pptx', 'zip'].includes(extname(path).slice(1).toLowerCase())

const isPdfData = (data: Buffer) => data.subarray(0, 5).toString('latin1') === '%PDF-'
const isZipData = (data: Buffer) => data.length >= 4 && data.readUInt32LE(0) === 0x04034b50

export async function parseDocument(path: string, data: Buffer): Promise<string> {
  const format = extname(path).slice(1).toLowerCase()
  const isPdf = isPdfData(data)
  const isZip = isZipData(data)
  const cannot = (why: string) => cannotRead(path, data.length, why)

  if (NO_READER.has(format)) return cannot(`there is no reader for .${format} files.`)
  if (isDocument(path, data)) {
    if (data.length > MAX_DOCUMENT) return cannot('it is larger than the 25 MB a document can have.')
    try {
      if (isPdf) return (await pdfText(data)) ?? cannot('no text in it, probably scanned images (no OCR).')
      if (isZip) return zipText(data)
    } catch (error) {
      const why = (error as Error).name === 'PasswordException' ? 'it is password protected' : 'it is damaged'
      return cannot(`${why}.`)
    }
    return cannot(`it is not a valid .${format} file.`)
  }
  if (data[0] === 0xff && data[1] === 0xfe) return data.subarray(2).toString('utf16le')
  if (BINARY_FORMATS.has(format) || data.subarray(0, 8192).includes(0))
    return cannot(`it is not a text file and there is no reader for this format.`)
  return data.toString('utf8')
}

async function pdfText(data: Buffer) {
  const { getDocumentProxy } = await import('unpdf')
  const pdf = await getDocumentProxy(new Uint8Array(data), { verbosity: 0 })
  try {
    const out = new Output()
    let found = false
    for (let n = 1; n <= Math.min(pdf.numPages, MAX_PAGES) && !out.full; n++) {
      const { items } = await (await pdf.getPage(n)).getTextContent()
      const text = items.map((i) => ('str' in i ? `${i.str}${i.hasEOL ? '\n' : ''}` : '')).join('')
      found ||= Boolean(text.trim())
      out.add(`## Page ${n}\n${text.trim()}\n`)
    }
    if (!found) return null
    const cut = pdf.numPages > MAX_PAGES ? `, only the first ${MAX_PAGES} read` : ''
    return out.text(`[PDF, ${pdf.numPages} ${pdf.numPages === 1 ? 'page' : 'pages'}${cut}]`)
  } finally {
    await pdf.loadingTask.destroy()
  }
}

function zipText(data: Buffer) {
  const listed: { name: string; size: number }[] = []
  unzipSync(data, {
    filter: (f) => {
      listed.push({ name: f.name, size: f.originalSize })
      return false
    },
  })
  const names = new Set(listed.map((f) => f.name))
  const unpack = (wanted: (name: string) => boolean): Entries => {
    let total = 0
    return unzipSync(data, {
      filter: (f) => {
        if (!wanted(f.name)) return false
        total += Math.max(f.size, f.originalSize)
        if (total > MAX_UNPACKED) throw new Error('too large when unpacked')
        return true
      },
    })
  }
  if (names.has('word/document.xml')) return docxText(unpack((n) => n === 'word/document.xml'))
  if (names.has('xl/workbook.xml'))
    return xlsxText(unpack((n) => n.startsWith('xl/') && /\.(xml|rels)$/.test(n)))
  if (names.has('ppt/presentation.xml'))
    return pptxText(unpack((n) => n.startsWith('ppt/') && /\.(xml|rels)$/.test(n)))

  const out = new Output()
  for (const f of listed.slice(0, MAX_LISTED)) out.add(`${f.name} (${readableSize(f.size, 'en')})\n`)
  if (listed.length > MAX_LISTED) out.add(`… and ${listed.length - MAX_LISTED} more`)
  return out.text(`[ZIP, ${listed.length} entries. To open one, extract it with a command]`)
}

interface Tag {
  name: string
  closing: boolean
  empty: boolean
  attributes: string
  text: string
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

const decode = (s: string) =>
  s.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-z]+);/g, (all, e: string) => {
    if (e[0] !== '#') return ENTITIES[e] ?? all
    const code = e[1] === 'x' ? Number.parseInt(e.slice(2), 16) : Number(e.slice(1))
    return code <= 0x10ffff ? String.fromCodePoint(code) : all
  })

function* tags(xml: Uint8Array | undefined): Generator<Tag> {
  if (!xml) return
  const source = new TextDecoder().decode(xml)
  for (const m of source.matchAll(/<(\/?)([^\s<>/]+)(?![^\s<>/])([^<>]*)>([^<]*)/g))
    yield {
      closing: m[1] === '/',
      name: m[2] as string,
      attributes: m[3] as string,
      empty: (m[3] as string).endsWith('/'),
      text: decode(m[4] as string),
    }
}

const attribute = (t: Tag, name: string) => {
  const m = new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(t.attributes)
  return m ? decode(m[1] as string) : undefined
}

function docxText(files: Entries) {
  const out = new Output()
  let cell = 0
  for (const t of tags(files['word/document.xml'])) {
    if (out.full) break
    if (t.name === 'w:t' && !t.closing) out.add(t.text)
    else if (t.name === 'w:tab' && !attribute(t, 'w:val')) out.add('\t')
    else if (t.name === 'w:br') out.add('\n')
    else if (t.name === 'w:tc') {
      cell += t.closing ? -1 : 1
      if (t.closing) {
        out.trimEnd()
        out.add('\t')
      }
    } else if (t.name === 'w:p' && t.closing) out.add(cell > 0 ? ' ' : '\n')
    else if (t.name === 'w:tr' && t.closing) {
      out.trimEnd()
      out.add('\n')
    }
  }
  return out.text('[Word document]')
}

function targets(rels: Uint8Array | undefined, folder: string) {
  const map = new Map<string, string>()
  for (const t of tags(rels)) {
    const id = attribute(t, 'Id')
    const target = attribute(t, 'Target')
    if (t.name === 'Relationship' && id && target)
      map.set(id, target.startsWith('/') ? target.slice(1) : `${folder}/${target}`)
  }
  return map
}

function pptxText(files: Entries) {
  const rels = targets(files['ppt/_rels/presentation.xml.rels'], 'ppt')
  const out = new Output()
  const seen = new Set<string>()
  for (const t of tags(files['ppt/presentation.xml'])) {
    if (out.full) break
    const target = t.name === 'p:sldId' ? (rels.get(attribute(t, 'r:id') ?? '') ?? '') : ''
    if (t.name !== 'p:sldId' || seen.has(target)) continue
    if (target) seen.add(target)
    const slide = new Output()
    for (const s of tags(files[target])) {
      if (slide.full) break
      if (s.name === 'a:t' && !s.closing) slide.add(s.text)
      else if (s.name === 'a:br' || (s.name === 'a:p' && s.closing)) slide.add('\n')
    }
    out.add(`${slide.text(`## Slide ${seen.size}`)}\n`)
  }
  return out.text(`[Presentation, ${seen.size} ${seen.size === 1 ? 'slide' : 'slides'}]`)
}

function richStrings(all: Iterable<Tag>) {
  const found: string[] = []
  let phonetic = false
  for (const t of all) {
    if (t.name === 'si' && !t.closing) found.push('')
    else if (t.name === 'rPh') phonetic = !t.closing
    else if (t.name === 't' && !t.closing && !phonetic && found.length) found[found.length - 1] += t.text
  }
  return found
}

function dateStyles(styles: Uint8Array | undefined) {
  const custom = new Set<number>()
  const dates: boolean[] = []
  let inCells = false
  for (const t of tags(styles)) {
    if (t.name === 'numFmt') {
      const code = (attribute(t, 'formatCode') ?? '').replace(/"[^"]*"|\[[^[\]]*\]|\\./g, '')
      if (/[dmyhs]/i.test(code)) custom.add(Number(attribute(t, 'numFmtId')))
    } else if (t.name === 'cellXfs') inCells = !t.closing
    else if (inCells && t.name === 'xf' && !t.closing) {
      const id = Number(attribute(t, 'numFmtId'))
      dates.push((id >= 14 && id <= 22) || (id >= 45 && id <= 47) || custom.has(id))
    }
  }
  return dates
}

function dateOf(serial: number, from1904: boolean) {
  const day = 86_400_000
  const origin = from1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30)
  const at = new Date(origin + Math.round(serial * 86_400) * 1000)
  if (Number.isNaN(at.getTime())) return String(serial)
  const [date, time] = at.toISOString().split('T') as [string, string]
  if (serial >= 0 && serial * day < day) return time.slice(0, 8)
  return Number.isInteger(serial) ? date : `${date} ${time.slice(0, 8)}`
}

const columnOf = (reference: string) =>
  [...reference.replace(/[0-9]/g, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1

function sheetRows(
  xml: Uint8Array | undefined,
  value: (type: string, style: number, raw: string) => string,
  out: Output,
) {
  let rows = 0
  let row: string[] = []
  let length = 0
  let number = 0
  let cell = { column: 0, type: '', style: 0, raw: '' }
  let reading = false
  const write = () => {
    out.add(`${number}\t${Array.from(row, (v) => v ?? '').join('\t')}\n`)
    rows++
  }
  for (const t of tags(xml)) {
    if (out.full) break
    if (t.name === 'row' && !t.closing) {
      number = Number(attribute(t, 'r')) || number + 1
      row = []
      length = 0
    } else if (t.name === 'c' && !t.closing && !t.empty) {
      const reference = attribute(t, 'r')
      cell = {
        column: reference ? columnOf(reference) : row.length,
        type: attribute(t, 't') ?? '',
        style: Number(attribute(t, 's') ?? 0),
        raw: '',
      }
    } else if (t.name === 'v' || t.name === 't') {
      reading = !t.closing && !t.empty
      if (reading) cell.raw += t.text
    } else if (t.name === 'c' && t.closing) {
      if (cell.column >= 0 && cell.column < MAX_COLUMNS && cell.raw !== '') {
        const found = value(cell.type, cell.style, cell.raw)
        row[cell.column] = found
        length += found.length
        if (length > out.room) write()
      }
    } else if (t.name === 'row' && t.closing && row.length) write()
  }
  return rows
}

function xlsxText(files: Entries) {
  const shared = richStrings(tags(files['xl/sharedStrings.xml']))
  const dates = dateStyles(files['xl/styles.xml'])
  const rels = targets(files['xl/_rels/workbook.xml.rels'], 'xl')
  const out = new Output()
  const seen = new Set<string>()
  let sheets = 0
  let from1904 = false
  const value = (type: string, style: number, raw: string) => {
    if (type === 's') return shared[Number(raw)] ?? ''
    if (type === 'b') return raw === '1' ? 'TRUE' : 'FALSE'
    if ((type === '' || type === 'n') && dates[style]) return dateOf(Number(raw), from1904)
    return raw.replace(/[\t\n\r]+/g, ' ')
  }
  for (const t of tags(files['xl/workbook.xml'])) {
    if (t.name === 'workbookPr') from1904 = ['1', 'true'].includes(attribute(t, 'date1904') ?? '')
    if (t.name !== 'sheet' || out.full) continue
    const target = rels.get(attribute(t, 'r:id') ?? '') ?? ''
    if (seen.has(target)) continue
    if (target) seen.add(target)
    sheets++
    out.add(`## ${attribute(t, 'name')}\n`)
    if (!sheetRows(files[target], value, out)) out.add('(empty)\n')
  }
  const header = `[Spreadsheet, ${sheets} ${sheets === 1 ? 'sheet' : 'sheets'}. Each line: row number, then the columns from A, separated by tabs]`
  return out.text(header)
}
