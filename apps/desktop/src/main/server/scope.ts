import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { tr } from '../i18n'
import { isBroto, terminalPath } from './localServer'

const CANDIDATES =
  process.platform === 'darwin'
    ? ['tailscale', '/Applications/Tailscale.app/Contents/MacOS/Tailscale', '/usr/local/bin/tailscale']
    : process.platform === 'win32'
      ? ['tailscale', 'C:\\Program Files\\Tailscale\\tailscale.exe']
      : ['tailscale']

export const DOWNLOAD_TAILSCALE = 'https://tailscale.com/download'

function exec(bin: string, args: string[]): Promise<string> {
  return terminalPath().then(
    (PATH) =>
      new Promise((ok, failure) =>
        execFile(bin, args, { env: { ...process.env, PATH }, timeout: 20_000 }, (e, output, error) =>
          e
            ? failure(
                new Error(
                  String(error || e.message)
                    .trim()
                    .slice(0, 300),
                ),
              )
            : ok(String(output)),
        ),
      ),
  )
}

let binary: string | null | undefined
async function find(): Promise<string | null> {
  for (const c of CANDIDATES) {
    if (c.includes('/') || c.includes('\\')) {
      if (existsSync(c)) return c
      continue
    }
    try {
      await exec(c, ['version'])
      return c
    } catch {}
  }
  return null
}
async function tailscale(): Promise<string | null> {
  if (binary === undefined) binary = await find()
  return binary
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
    return JSON.parse(await exec(bin, ['status', '--json'])) as StatusTs
  } catch {
    return null
  }
}

const withoutPoint = (d?: string) => (d ?? '').replace(/\.$/, '')

export interface TailscaleState {
  instalado: boolean
  ligado: boolean
  nome: string | null
}

export async function tailscaleState(): Promise<TailscaleState> {
  const bin = await tailscale()
  if (!bin) return { instalado: false, ligado: false, nome: null }
  const s = await status()
  return {
    instalado: true,
    ligado: s?.BackendState === 'Running',
    nome: withoutPoint(s?.Self?.DNSName) || null,
  }
}

export async function enableTailscale(port: number, internet = false): Promise<string> {
  const bin = await tailscale()
  if (!bin) throw new Error(tr('reach.noTailscale'))
  const s = await status()
  if (s?.BackendState !== 'Running') throw new Error(tr('reach.signIn'))
  try {
    await exec(bin, [internet ? 'funnel' : 'serve', '--bg', '--https=443', `http://127.0.0.1:${port}`])
  } catch (e) {
    const m = (e as Error).message
    if (/funnel/i.test(m) && /not enabled|not allowed|policy|attribute/i.test(m))
      throw new Error(tr('reach.funnel'))
    if (/https/i.test(m) && /enable|disabled|not enabled/i.test(m)) throw new Error(tr('reach.https'))
    throw new Error(tr('reach.refused', { m }))
  }
  return `https://${withoutPoint(s.Self?.DNSName)}`
}

export async function disableTailscale() {
  const bin = await tailscale()
  if (!bin) return
  await exec(bin, ['funnel', '--https=443', 'off']).catch(() => {})
  await exec(bin, ['serve', '--https=443', 'off']).catch(() => {})
}

export async function networkServers(): Promise<{ nome: string; endereco: string }[]> {
  const s = await status()
  if (!s?.Peer || s.BackendState !== 'Running') return []
  const pairs = Object.values(s.Peer)
    .filter((p) => p.Online && p.DNSName)
    .slice(0, 30)
  const findings = await Promise.all(
    pairs.map(async (p) => {
      const address = `https://${withoutPoint(p.DNSName)}`
      return (await isBroto(address, 2000))
        ? { nome: p.HostName ?? withoutPoint(p.DNSName), endereco: address }
        : null
    }),
  )
  return findings.filter((x): x is { nome: string; endereco: string } => Boolean(x))
}
