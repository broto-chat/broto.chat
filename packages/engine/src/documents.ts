import { extname } from 'node:path'
import { BINARY_FORMATS, readableSize } from '@broto/types'
import { unzipSync } from 'fflate'

const MAX_DOCUMENT = 25 * 1024 * 1024
const MAX_UNPACKED = 50 * 1024 * 1024
const MAX_PAGES = 300
const MAX_LISTED = 500
const MAX_COLUMNS = 256
const NO_READER = new Set(['odt', 'ods', 'odp', 'epub', 'doc', 'xls', 'ppt'])

type Entries = Record<string, Uint8Array>

/** What `ler_arquivo` shows for a file: the text of a document, a listing, or why it cannot be read. */
export async function documentText(path: string, data: Buffer): Promise<string> {
  const format = extname(path).slice(1).toLowerCase()
  const isPdf = data.subarray(0, 5).toString('latin1') === '%PDF-'
  const isZip = data.length >= 4 && data.readUInt32LE(0) === 0x04034b50
  const cannot = (why: string) => `Cannot read ${path} (${readableSize(data.length, 'en')}): ${why}`

  if (NO_READER.has(format)) return cannot(`there is no reader for .${format} files.`)
  if (isPdf || isZip || ['pdf', 'docx', 'xlsx', 'pptx', 'zip'].includes(format)) {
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
    const pages: string[] = []
    let found = false
    for (let n = 1; n <= Math.min(pdf.numPages, MAX_PAGES); n++) {
      const { items } = await (await pdf.getPage(n)).getTextContent()
      const text = items.map((i) => ('str' in i ? `${i.str}${i.hasEOL ? '\n' : ''}` : '')).join('')
      found ||= Boolean(text.trim())
      pages.push(`## Page ${n}\n${text.trim()}`)
    }
    if (!found) return null
    const cut = pdf.numPages > MAX_PAGES ? `, only the first ${MAX_PAGES} read` : ''
    return `[PDF, ${pdf.numPages} ${pdf.numPages === 1 ? 'page' : 'pages'}${cut}]\n${pages.join('\n')}`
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
        total += f.originalSize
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

  const lines = listed.slice(0, MAX_LISTED).map((f) => `${f.name} (${readableSize(f.size, 'en')})`)
  const more = listed.length > MAX_LISTED ? `\n… and ${listed.length - MAX_LISTED} more` : ''
  return `[ZIP, ${listed.length} entries. To open one, extract it with a command]\n${lines.join('\n')}${more}`
}

interface Tag {
  name: string
  closing: boolean
  empty: boolean
  attributes: string
  /** Text right after the tag, already decoded. */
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
  for (const m of source.matchAll(/<(\/?)([^\s<>/]+)([^<>]*)>([^<]*)/g))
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
  let out = ''
  let cell = 0
  for (const t of tags(files['word/document.xml'])) {
    if (t.name === 'w:t' && !t.closing) out += t.text
    else if (t.name === 'w:tab' && !attribute(t, 'w:val')) out += '\t'
    else if (t.name === 'w:br') out += '\n'
    else if (t.name === 'w:tc') {
      cell += t.closing ? -1 : 1
      if (t.closing) out = `${out.trimEnd()}\t`
    } else if (t.name === 'w:p' && t.closing) out += cell > 0 ? ' ' : '\n'
    else if (t.name === 'w:tr' && t.closing) out = `${out.trimEnd()}\n`
  }
  return `[Word document]\n${out.trimEnd()}`
}

/** Relationship id to the path inside the package, for the file that owns the .rels. */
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
  const slides: string[] = []
  for (const t of tags(files['ppt/presentation.xml'])) {
    if (t.name !== 'p:sldId') continue
    let out = ''
    for (const s of tags(files[rels.get(attribute(t, 'r:id') ?? '') ?? ''])) {
      if (s.name === 'a:t' && !s.closing) out += s.text
      else if (s.name === 'a:br' || (s.name === 'a:p' && s.closing)) out += '\n'
    }
    slides.push(`## Slide ${slides.length + 1}\n${out.trim()}`)
  }
  return `[Presentation, ${slides.length} ${slides.length === 1 ? 'slide' : 'slides'}]\n${slides.join('\n')}`
}

/** The text of each `<si>` or `<is>`, leaving out the phonetic guides. */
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

/** Which cell styles show a number as a date or a time. */
function dateStyles(styles: Uint8Array | undefined) {
  const custom = new Set<number>()
  const dates: boolean[] = []
  let inCells = false
  for (const t of tags(styles)) {
    if (t.name === 'numFmt') {
      const code = (attribute(t, 'formatCode') ?? '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')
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

function sheetRows(xml: Uint8Array | undefined, value: (type: string, style: number, raw: string) => string) {
  const rows: string[] = []
  let row: string[] = []
  let number = 0
  let cell = { column: 0, type: '', style: 0, raw: '' }
  let reading = false
  for (const t of tags(xml)) {
    if (t.name === 'row' && !t.closing) {
      number = Number(attribute(t, 'r')) || number + 1
      row = []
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
      if (cell.column >= 0 && cell.column < MAX_COLUMNS && cell.raw !== '')
        row[cell.column] = value(cell.type, cell.style, cell.raw)
    } else if (t.name === 'row' && t.closing && row.length)
      rows.push(`${number}\t${Array.from(row, (v) => v ?? '').join('\t')}`)
  }
  return rows
}

function xlsxText(files: Entries) {
  const shared = richStrings(tags(files['xl/sharedStrings.xml']))
  const dates = dateStyles(files['xl/styles.xml'])
  const rels = targets(files['xl/_rels/workbook.xml.rels'], 'xl')
  const sheets: string[] = []
  let from1904 = false
  const value = (type: string, style: number, raw: string) => {
    if (type === 's') return shared[Number(raw)] ?? ''
    if (type === 'b') return raw === '1' ? 'TRUE' : 'FALSE'
    if ((type === '' || type === 'n') && dates[style]) return dateOf(Number(raw), from1904)
    return raw.replace(/[\t\n\r]+/g, ' ')
  }
  for (const t of tags(files['xl/workbook.xml'])) {
    if (t.name === 'workbookPr') from1904 = ['1', 'true'].includes(attribute(t, 'date1904') ?? '')
    if (t.name !== 'sheet') continue
    const rows = sheetRows(files[rels.get(attribute(t, 'r:id') ?? '') ?? ''], value)
    sheets.push(`## ${attribute(t, 'name')}\n${rows.join('\n') || '(empty)'}`)
  }
  return `[Spreadsheet, ${sheets.length} ${sheets.length === 1 ? 'sheet' : 'sheets'}. Each line: row number, then the columns from A, separated by tabs]\n${sheets.join('\n')}`
}
