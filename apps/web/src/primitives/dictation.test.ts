import { expect, test } from 'bun:test'
import { encodeWav, insertDictation, mergeSaid, pauseForClose, Resampler, Slicer } from './dictation'

test('the dictation WAV is 16-bit mono PCM, with clamped samples', () => {
  const wav = encodeWav(new Float32Array([0, 0.5, -1, 2]), 16000)
  const v = new DataView(wav.buffer)
  const tag = (i: number) => String.fromCharCode(...wav.slice(i, i + 4))
  expect([tag(0), tag(8), tag(12), tag(36)]).toEqual(['RIFF', 'WAVE', 'fmt ', 'data'])
  expect(v.getUint16(20, true)).toBe(1)
  expect(v.getUint16(22, true)).toBe(1)
  expect(v.getUint32(24, true)).toBe(16000)
  expect(v.getUint16(34, true)).toBe(16)
  expect(v.getUint32(40, true)).toBe(8)
  expect([0, 1, 2, 3].map((i) => v.getInt16(44 + i * 2, true))).toEqual([0, 16383, -32768, 32767])
})

test('dictation goes in at the cursor, with the right spaces', () => {
  expect(insertDictation('', ' fix the PR ')).toEqual({ texto: 'fix the PR', cursor: 10 })
  expect(insertDictation('@Teo', 'fix the PR')).toEqual({ texto: '@Teo fix the PR', cursor: 15 })
  expect(insertDictation('Hi  all good', 'Teo,', 3)).toEqual({ texto: 'Hi Teo, all good', cursor: 7 })
  expect(insertDictation('Hi, how are you?', 'Teo', 2)).toEqual({ texto: 'Hi Teo, how are you?', cursor: 6 })
  // the selection goes out and the dictation takes its place
  expect(insertDictation('send the old file today', 'new', 9, 12).texto).toBe('send the new file today')
  expect(insertDictation('stays same', '   ')).toEqual({ texto: 'stays same', cursor: 10 })
})

/** Test sound: speech is a high sine wave, silence a low hiss. */
const sound = (parts: [tipo: 'fala' | 'quieto', ms: number][], rate = 16000) => {
  const n = parts.reduce((s, [, ms]) => s + (ms * rate) / 1000, 0)
  const x = new Float32Array(n)
  let i = 0
  for (const [type, ms] of parts)
    for (let k = 0; k < (ms * rate) / 1000; k++, i++)
      x[i] = type === 'fala' ? 0.3 * Math.sin((2 * Math.PI * 220 * i) / rate) : 0.001 * Math.sin(i * 1.7)
  return x
}
const ms = (t: Float32Array) => Math.round((t.length / 16000) * 1000)

test('the slicer closes a chunk at each pause and ignores silence', () => {
  const f = new Slicer()
  const x = sound([
    ['quieto', 2000],
    ['fala', 1500],
    ['quieto', 1000],
    ['fala', 900],
    ['quieto', 3000],
  ])
  // in chunks of the size the browser delivers
  const snippets: Float32Array[] = []
  for (let i = 0; i < x.length; i += 2048) snippets.push(...f.push(x.subarray(i, i + 2048)))
  expect(snippets).toHaveLength(2)
  // each with the speech, a little before and a breath after; none of the 2 s of silence at the start
  expect(ms(snippets[0] as Float32Array)).toBeGreaterThanOrEqual(1500)
  expect(ms(snippets[0] as Float32Array)).toBeLessThan(2100)
  expect(ms(snippets[1] as Float32Array)).toBeGreaterThanOrEqual(900)
  expect(ms(snippets[1] as Float32Array)).toBeLessThan(1500)
  expect(f.open()).toBeNull()
  expect(f.close()).toBeNull()
})

test('the slicer says where each chunk fell in the recording', () => {
  const f = new Slicer()
  const x = sound([
    ['quieto', 2000],
    ['fala', 1500],
    ['quieto', 1000],
    ['fala', 800],
    ['quieto', 3000],
    ['fala', 500],
  ])
  const where: number[] = []
  for (let i = 0; i < x.length; i += 2048)
    for (const t of f.pushWithPosition(x.subarray(i, i + 2048))) where.push((t.inicio / 16000) * 1000)
  const end = f.closeWithPosition()
  if (end) where.push((end.inicio / 16000) * 1000)
  // each starts a little before the speech (the 300 ms before): at 2 s, 4.5 s and 8.3 s
  expect(where).toHaveLength(3)
  for (const [i, speech] of [2000, 4500, 8300].entries()) {
    expect(where[i]).toBeGreaterThanOrEqual(speech - 330)
    expect(where[i]).toBeLessThanOrEqual(speech)
  }
})

test('the slicer shows the chunk in progress and delivers the rest on close', () => {
  const f = new Slicer()
  expect(f.push(sound([['quieto', 500]]))).toEqual([])
  expect(f.open()).toBeNull()
  expect(f.push(sound([['fala', 1200]]))).toEqual([])
  expect(ms(f.open() as Float32Array)).toBeGreaterThanOrEqual(1200)
  expect(ms(f.close() as Float32Array)).toBeGreaterThanOrEqual(1200)
  expect(f.open()).toBeNull()
})

test('speech without a pause is cut at the quietest point, losing nothing', () => {
  const f = new Slicer({ maximoMs: 6000 })
  const x = sound([
    ['fala', 3000],
    ['quieto', 300],
    ['fala', 4000],
  ])
  const snippets = f.push(x)
  expect(snippets).toHaveLength(1)
  // the cut lands on the short breath, between 3 and 3.3 s
  expect(ms(snippets[0] as Float32Array)).toBeGreaterThanOrEqual(3000)
  expect(ms(snippets[0] as Float32Array)).toBeLessThanOrEqual(3300)
  const rest = f.close() as Float32Array
  expect((snippets[0]?.length ?? 0) + rest.length).toBe(x.length - (x.length % 480))
})

test('a lone click does not open a chunk', () => {
  const f = new Slicer()
  expect(
    f.push(
      sound([
        ['quieto', 600],
        ['fala', 30],
        ['quieto', 2000],
      ]),
    ),
  ).toEqual([])
  expect(f.close()).toBeNull()
})

test('the resampler takes 48 kHz to 16 kHz in chunks, without losing samples', () => {
  const r = new Resampler(48000)
  const x = sound([['fala', 1000]], 48000)
  let n = 0
  for (let i = 0; i < x.length; i += 1000) n += r.push(x.subarray(i, i + 1000)).length
  expect(n).toBe(16000)
  // 44.1 kHz does not divide evenly, and it still adds up
  const r2 = new Resampler(44100)
  let n2 = 0
  for (let i = 0; i < 44100; i += 4096) n2 += r2.push(new Float32Array(Math.min(4096, 44100 - i))).length
  expect(Math.abs(n2 - 16000)).toBeLessThanOrEqual(1)
  expect(mergeSaid([' Good morning ', '', 'all good?'])).toBe('Good morning all good?')
})

test('adaptive cut for meetings: short utterances with a short pause stay together; a long pause closes', () => {
  const f = new Slicer({ pausaMs: 600, minimoMs: 3000, alvoMs: 20_000, maximoMs: 25_000 })
  const x = sound([
    ['fala', 1000],
    ['quieto', 700],
    ['fala', 1200],
    ['quieto', 800],
    ['fala', 1500],
    ['quieto', 3000],
  ])
  const snippets: Float32Array[] = []
  for (let i = 0; i < x.length; i += 2048) snippets.push(...f.push(x.subarray(i, i + 2048)))
  // the three utterances become a single chunk (context for the voice engine), closed by the long pause
  expect(snippets).toHaveLength(1)
  expect(ms(snippets[0] as Float32Array)).toBeGreaterThanOrEqual(5000)
})

test('the required pause drops as the chunk grows', () => {
  // 600 ms = 20 frames of 30 ms; minimum 100 frames (3 s), target 667 (20 s)
  expect(pauseForClose(50, 20, 100, 667)).toBe(60)
  expect(pauseForClose(100, 20, 100, 667)).toBe(40)
  expect(pauseForClose(667, 20, 100, 667)).toBe(10)
  expect(pauseForClose(50, 20, 0, 0)).toBe(20)
})
