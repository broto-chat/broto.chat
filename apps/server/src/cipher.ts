import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export function masterSecret(dataDir: string, defined?: string) {
  if (defined) return defined
  mkdirSync(dataDir, { recursive: true })
  const file = join(dataDir, 'segredo')
  if (existsSync(file)) return readFileSync(file, 'utf8').trim()
  const fresh = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')
  writeFileSync(file, fresh, { mode: 0o600 })
  return fresh
}

export async function createCipher(secret: string) {
  const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`broto.chat:${secret}`))
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])
  return {
    async cifra(text: string) {
      const iv = crypto.getRandomValues(new Uint8Array(12))
      const c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text))
      return `${Buffer.from(iv).toString('base64url')}.${Buffer.from(c).toString('base64url')}`
    },
    async decifra(value: string) {
      const [iv, c] = value.split('.')
      if (!iv || !c) throw new Error('malformed secret')
      const p = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: Buffer.from(iv, 'base64url') },
        key,
        Buffer.from(c, 'base64url'),
      )
      return new TextDecoder().decode(p)
    },
  }
}

export type Cipher = Awaited<ReturnType<typeof createCipher>>
