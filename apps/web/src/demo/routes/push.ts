import type { RequestRecord, ResponseRecord } from '../server'

const devices = [
  { id: 'a1b2c3d4e5f60718', nome: 'Chrome no Mac', app: false, criadoEm: Date.UTC(2026, 11, 14, 12, 12) },
  { id: '9f8e7d6c5b4a3921', nome: 'Firefox no Linux', app: false, criadoEm: Date.UTC(2026, 11, 2, 18, 40) },
]

export function pushRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [r2, r3] = p.partes
  if (r2 !== 'push') return undefined
  if (r3 === 'inscricoes' && p.metodo === 'GET') return [200, { aparelhos: devices }]
  if (r3 === 'inscricoes' && p.metodo === 'DELETE') return [200, { ok: true }]
  if (r3 === 'teste' && p.metodo === 'POST')
    return [200, { ok: true, aparelhos: devices.length, enviados: 1 }]
  return undefined
}
