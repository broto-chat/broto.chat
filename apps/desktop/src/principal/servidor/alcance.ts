import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { tr } from '../i18n'
import { ehBroto, pathDoTerminal } from './servidorLocal'

const CANDIDATOS =
  process.platform === 'darwin'
    ? ['tailscale', '/Applications/Tailscale.app/Contents/MacOS/Tailscale', '/usr/local/bin/tailscale']
    : process.platform === 'win32'
      ? ['tailscale', 'C:\\Program Files\\Tailscale\\tailscale.exe']
      : ['tailscale']

export const DOWNLOAD_TAILSCALE = 'https://tailscale.com/download'

function roda(bin: string, args: string[]): Promise<string> {
  return pathDoTerminal().then(
    (PATH) =>
      new Promise((ok, falha) =>
        execFile(bin, args, { env: { ...process.env, PATH }, timeout: 20_000 }, (e, saida, erro) =>
          e
            ? falha(
                new Error(
                  String(erro || e.message)
                    .trim()
                    .slice(0, 300),
                ),
              )
            : ok(String(saida)),
        ),
      ),
  )
}

let binario: string | null | undefined
async function acha(): Promise<string | null> {
  for (const c of CANDIDATOS) {
    if (c.includes('/') || c.includes('\\')) {
      if (existsSync(c)) return c
      continue
    }
    try {
      await roda(c, ['version'])
      return c
    } catch {}
  }
  return null
}
async function tailscale(): Promise<string | null> {
  if (binario === undefined) binario = await acha()
  return binario
}

interface StatusTs {
  BackendState?: string
  Self?: { DNSName?: string }
  Peer?: Record<string, { DNSName?: string; Online?: boolean; HostName?: string; OS?: string }>
}

async function status(): Promise<StatusTs | null> {
  const bin = await tailscale()
  if (!bin) return null
  try {
    return JSON.parse(await roda(bin, ['status', '--json'])) as StatusTs
  } catch {
    return null
  }
}

const semPonto = (d?: string) => (d ?? '').replace(/\.$/, '')

export interface EstadoTailscale {
  instalado: boolean
  ligado: boolean
  nome: string | null
}

export async function estadoTailscale(): Promise<EstadoTailscale> {
  const bin = await tailscale()
  if (!bin) return { instalado: false, ligado: false, nome: null }
  const s = await status()
  return { instalado: true, ligado: s?.BackendState === 'Running', nome: semPonto(s?.Self?.DNSName) || null }
}

export async function ligaTailscale(porta: number, internet = false): Promise<string> {
  const bin = await tailscale()
  if (!bin) throw new Error(tr('reach.noTailscale'))
  const s = await status()
  if (s?.BackendState !== 'Running') throw new Error(tr('reach.signIn'))
  try {
    await roda(bin, [internet ? 'funnel' : 'serve', '--bg', '--https=443', `http://127.0.0.1:${porta}`])
  } catch (e) {
    const m = (e as Error).message
    if (/funnel/i.test(m) && /not enabled|not allowed|policy|attribute/i.test(m))
      throw new Error(tr('reach.funnel'))
    if (/https/i.test(m) && /enable|disabled|not enabled/i.test(m)) throw new Error(tr('reach.https'))
    throw new Error(tr('reach.refused', { m }))
  }
  return `https://${semPonto(s.Self?.DNSName)}`
}

export async function desligaTailscale() {
  const bin = await tailscale()
  if (!bin) return
  await roda(bin, ['funnel', '--https=443', 'off']).catch(() => {})
  await roda(bin, ['serve', '--https=443', 'off']).catch(() => {})
}

export async function servidoresNaRede(): Promise<{ nome: string; endereco: string }[]> {
  const s = await status()
  if (!s?.Peer || s.BackendState !== 'Running') return []
  const pares = Object.values(s.Peer)
    .filter((p) => p.Online && p.DNSName)
    .slice(0, 30)
  const achados = await Promise.all(
    pares.map(async (p) => {
      const endereco = `https://${semPonto(p.DNSName)}`
      return (await ehBroto(endereco, 2000)) ? { nome: p.HostName ?? semPonto(p.DNSName), endereco } : null
    }),
  )
  return achados.filter((x): x is { nome: string; endereco: string } => Boolean(x))
}
