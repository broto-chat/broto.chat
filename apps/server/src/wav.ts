export function writeWav(samples: Float32Array, rate: number): Uint8Array {
  const data = samples.length * 2
  const wav = new Uint8Array(44 + data)
  const v = new DataView(wav.buffer)
  const text = (i: number, t: string) => {
    for (let k = 0; k < t.length; k++) wav[i + k] = t.charCodeAt(k)
  }
  text(0, 'RIFF')
  v.setUint32(4, 36 + data, true)
  text(8, 'WAVE')
  text(12, 'fmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 1, true)
  v.setUint32(24, rate, true)
  v.setUint32(28, rate * 2, true)
  v.setUint16(32, 2, true)
  v.setUint16(34, 16, true)
  text(36, 'data')
  v.setUint32(40, data, true)
  for (let i = 0; i < samples.length; i++) {
    const a = Math.max(-1, Math.min(1, samples[i] ?? 0))
    v.setInt16(44 + i * 2, a < 0 ? a * 32768 : a * 32767, true)
  }
  return wav
}
