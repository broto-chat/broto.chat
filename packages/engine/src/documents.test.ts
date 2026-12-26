import { afterEach, describe, expect, spyOn, test } from 'bun:test'
import { rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { temporaryFolder } from '@broto/types/temporary'
import { strToU8, zipSync, zlibSync } from 'fflate'
import { documentText } from './documentProcess'
import { parseDocument } from './documents'
import { TOOLS } from './tools'
import type { Context } from './tools/common'

const folders: string[] = []
afterEach(() => {
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
})

async function read(name: string, data: Uint8Array, args: Record<string, unknown> = {}) {
  const folder = temporaryFolder('broto-doc-')
  folders.push(folder)
  writeFileSync(join(folder, name), data)
  const tool = TOOLS.find((f) => f.nome === 'read_file')
  const ctx = { pasta: folder, agente: { id: 'a1' } } as unknown as Context
  return String(await tool?.executa(ctx, { caminho: name, ...args }))
}

const zip = (files: Record<string, string>) =>
  zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)])))

function pdf(line: string) {
  const content = zlibSync(strToU8(`BT /F1 12 Tf 72 700 Td (${line}) Tj ET`))
  const objects = [
    '<</Type/Catalog/Pages 2 0 R>>',
    '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>',
    content,
    '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>',
  ]
  const parts: Buffer[] = [Buffer.from('%PDF-1.5\n')]
  const offsets: number[] = []
  const size = () => parts.reduce((n, p) => n + p.length, 0)
  objects.forEach((o, i) => {
    offsets.push(size())
    if (typeof o === 'string') parts.push(Buffer.from(`${i + 1} 0 obj\n${o}\nendobj\n`))
    else
      parts.push(
        Buffer.from(`${i + 1} 0 obj\n<</Filter/FlateDecode/Length ${o.length}>>\nstream\n`),
        Buffer.from(o),
        Buffer.from('\nendstream\nendobj\n'),
      )
  })
  const xref = size()
  const table = offsets.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')
  parts.push(
    Buffer.from(
      `xref\n0 6\n0000000000 65535 f \n${table}trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`,
    ),
  )
  return Buffer.concat(parts)
}

describe('read_file with documents', () => {
  test('PDF', async () => {
    const out = await read('a.pdf', pdf('Invoice total 4321'))
    expect(out).toContain('[PDF, 1 page]')
    expect(out).toContain('Invoice total 4321')
    expect(out).not.toContain('endstream')
  })

  test('DOCX: paragraphs, table cells and entities', async () => {
    const out = await read(
      'a.docx',
      zip({
        'word/document.xml':
          '<w:document><w:body><w:p><w:r><w:t>Contract</w:t></w:r><w:r><w:t xml:space="preserve"> A &amp; B</w:t></w:r></w:p>' +
          '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Item</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Price</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>',
      }),
    )
    expect(out).toContain('Contract A & B')
    expect(out).toContain('Item\tPrice')
    expect(out).not.toContain('<w:')
  })

  test('XLSX: sheet names, shared strings, empty columns and dates', async () => {
    const out = await read(
      'a.xlsx',
      zip({
        'xl/workbook.xml':
          '<workbook><sheets><sheet name="Sales" sheetId="1" r:id="rId1"/></sheets></workbook>',
        'xl/_rels/workbook.xml.rels':
          '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
        'xl/sharedStrings.xml': '<sst><si><t>Client</t></si><si><r><t>An</t></r><r><t>a</t></r></si></sst>',
        'xl/styles.xml': '<styleSheet><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>',
        'xl/worksheets/sheet1.xml':
          '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t>When</t></is></c></row>' +
          '<row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2"><f>1+1</f><v>2</v></c><c r="C2" s="1"><v>46381</v></c><c r="D2" s="1"/></row></sheetData></worksheet>',
      }),
    )
    expect(out).toContain('## Sales')
    expect(out).toContain('1\tClient\t\tWhen')
    expect(out).toContain('2\tAna\t2\t2026-12-25')
  })

  test('PPTX: slides in presentation order', async () => {
    const slide = (text: string) => `<p:sld><a:p><a:r><a:t>${text}</a:t></a:r></a:p></p:sld>`
    const out = await read(
      'a.pptx',
      zip({
        'ppt/presentation.xml':
          '<p:presentation><p:sldIdLst><p:sldId id="2" r:id="r2"/><p:sldId id="1" r:id="r1"/></p:sldIdLst></p:presentation>',
        'ppt/_rels/presentation.xml.rels':
          '<Relationships><Relationship Id="r1" Target="slides/slide1.xml"/><Relationship Id="r2" Target="slides/slide2.xml"/></Relationships>',
        'ppt/slides/slide1.xml': slide('Closing'),
        'ppt/slides/slide2.xml': slide('Opening'),
      }),
    )
    expect(out).toContain('## Slide 1\nOpening')
    expect(out).toContain('## Slide 2\nClosing')
  })

  test('ZIP: lists what is inside without opening the files', async () => {
    const out = await read('a.zip', zip({ 'photos/one.png': 'xxxx', 'notes.txt': 'private words' }))
    expect(out).toContain('photos/one.png')
    expect(out).toContain('notes.txt (13 B)')
    expect(out).not.toContain('private words')
  })

  test('a format without a reader gives a warning, never the bytes', async () => {
    for (const [name, data] of [
      ['a.doc', Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 65, 66])],
      ['a.bin', Buffer.from([1, 2, 0, 3, 65, 66])],
      ['a.odt', zip({ 'content.xml': '<x>hidden</x>' })],
      ['broken.pdf', Buffer.from('%PDF-1.4 nothing here')],
      ['broken.docx', Buffer.from('not a zip')],
    ] as const) {
      const out = await read(name, data)
      expect(out).toStartWith(`Cannot read ${name}`)
      expect(out.length).toBeLessThan(400)
    }
  }, 30_000)

  test('a long document comes in chunks and text files stay as they are', async () => {
    const paragraphs = Array.from({ length: 30 }, (_, i) => `<w:p><w:t>p${i + 1}</w:t></w:p>`).join('')
    const out = await read('a.docx', zip({ 'word/document.xml': paragraphs }), { de_linha: 11, linhas: 2 })
    expect(out).toContain('p10\np11')
    expect(out).toContain('[continues: read_file with de_linha 13]')
    expect(await read('a.md', Buffer.from('# Title'))).toBe('# Title')
    expect(await read('u.txt', Buffer.from('\ufeffolá', 'utf16le'))).toBe('olá')
  })
})

const word = (body: string) => zip({ 'word/document.xml': body })

async function timed(name: string, data: Uint8Array) {
  const started = performance.now()
  const out = await parseDocument(name, Buffer.from(data))
  return { out, milliseconds: performance.now() - started }
}

function repeatedEntry(times: number, size: number) {
  const one = Buffer.from(zipSync({ 'word/document.xml': new Uint8Array(size) }, { level: 0 }))
  const end = one.length - 22
  const start = one.readUInt32LE(end + 16)
  const record = Buffer.from(one.subarray(start, end))
  record.writeUInt32LE(0, 24)
  const tail = Buffer.from(one.subarray(end))
  tail.writeUInt16LE(times, 8)
  tail.writeUInt16LE(times, 10)
  tail.writeUInt32LE(record.length * times, 12)
  return Buffer.concat([one.subarray(0, start), ...Array<Buffer>(times).fill(record), tail])
}

describe('limits of the document reader', () => {
  test('a tag that never closes is read in linear time', async () => {
    const { milliseconds } = await timed('a.docx', word(`<${'a'.repeat(200_000)}`))
    expect(milliseconds).toBeLessThan(15_000)
  }, 30_000)

  test('many table cells are read in linear time', async () => {
    const cells = '<w:tc><w:p><w:t>x</w:t></w:p></w:tc>'.repeat(300_000)
    const { out, milliseconds } = await timed('a.docx', word(`<w:tbl><w:tr>${cells}</w:tr></w:tbl>`))
    expect(out).toStartWith('[Word document]\nx\tx')
    expect(milliseconds).toBeLessThan(15_000)
  }, 30_000)

  test('PPTX: a slide listed many times is read once', async () => {
    const out = await read(
      'a.pptx',
      zip({
        'ppt/presentation.xml': '<p:sldId r:id="r1"/>'.repeat(300),
        'ppt/_rels/presentation.xml.rels': '<Relationship Id="r1" Target="slides/slide1.xml"/>',
        'ppt/slides/slide1.xml': '<a:p><a:t>once</a:t></a:p>',
      }),
    )
    expect(out).toBe('[Presentation, 1 slide]\n## Slide 1\nonce')
  })

  test('XLSX: a shared text repeated in many cells stops at the text limit', async () => {
    const out = await documentText(
      'a.xlsx',
      Buffer.from(
        zip({
          'xl/workbook.xml': '<sheet name="S" r:id="r1"/><sheet name="Again" r:id="r1"/>',
          'xl/_rels/workbook.xml.rels': '<Relationship Id="r1" Target="s.xml"/>',
          'xl/sharedStrings.xml': `<si><t>${'y'.repeat(100_000)}</t></si>`,
          'xl/s.xml': `<row>${'<c t="s"><v>0</v></c>'.repeat(200)}</row>`.repeat(200),
        }),
      ),
    )
    expect(out).toStartWith('[Spreadsheet, 1 sheet.')
    expect(out).toEndWith('[cut here: the document has more text than can be read at once]')
    expect(out.length).toBeLessThan(2_001_000)
  })

  test('stored entries that declare no size count by what they copy', async () => {
    const out = await read('a.docx', repeatedEntry(4, 15 * 1024 * 1024))
    expect(out).toStartWith('Cannot read a.docx')
  })

  test('the reader is stopped when it goes over the time or memory limit', async () => {
    const data = Buffer.from(word('<w:p><w:t>hello</w:t></w:p>'))
    const slow = await documentText('a.docx', data, { milliseconds: 1, bytes: Number.MAX_SAFE_INTEGER })
    expect(slow).toContain('it takes too long to read.')
    const long = Buffer.from(word('<w:p><w:t>x</w:t></w:p>'.repeat(300_000)))
    const big = await documentText('a.docx', long, { milliseconds: 30_000, bytes: 1 })
    expect(big).toContain('it needs too much memory to read.')
  }, 60_000)

  test('at most two readers are alive at once and the others wait their turn', async () => {
    const spawn = Bun.spawn
    let alive = 0
    let peak = 0
    const spy = spyOn(Bun, 'spawn').mockImplementation(((command: string[], options: object) => {
      const child = spawn(command, options)
      if (command[0] === process.execPath) {
        peak = Math.max(peak, ++alive)
        child.exited.then(() => alive--)
      }
      return child
    }) as typeof Bun.spawn)
    try {
      const data = Buffer.from(word('<w:p><w:t>hello</w:t></w:p>'))
      const out = await Promise.all(Array.from({ length: 5 }, () => documentText('a.docx', data)))
      expect(out).toEqual(Array(5).fill('[Word document]\nhello'))
      expect(peak).toBe(2)
    } finally {
      spy.mockRestore()
    }
  }, 60_000)

  test('readers stopped by the time limit free their place', async () => {
    const data = Buffer.from(word('<w:p><w:t>hello</w:t></w:p>'))
    const limits = { milliseconds: 1, bytes: Number.MAX_SAFE_INTEGER }
    const stopped = await Promise.all([
      documentText('a.docx', data, limits),
      documentText('a.docx', data, limits),
    ])
    for (const out of stopped) expect(out).toContain('it takes too long to read.')
    expect(await documentText('a.docx', data)).toBe('[Word document]\nhello')
  }, 60_000)
})
