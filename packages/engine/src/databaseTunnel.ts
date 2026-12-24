import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export interface SshTunnel {
  usuario: string
  host: string
  porta: number
  hostKey: string
  chave: string
}

const DESTINATION =
  /^ssh:\/\/([A-Za-z0-9][A-Za-z0-9._-]{0,63})@([A-Za-z0-9][A-Za-z0-9.-]{0,252}?)(?::(\d{1,5}))?(?=\s|hostkey:|$)/i
const HOST_KEY =
  /hostkey:\s*(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp(?:256|384|521))\s+([A-Za-z0-9+/]{20,}={0,2})/i
const KEY = /-----BEGIN ([A-Z ]*)PRIVATE KEY-----([\s\S]*?)-----END \1PRIVATE KEY-----/

export function readSshTunnel(value: string): SshTunnel {
  const text = value.trim()
  const d = DESTINATION.exec(text)
  if (!d) throw new Error('the tunnel starts with ssh://user@bastion:22')
  const port = Number(d[3] ?? 22)
  if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error('the bastion port is invalid')
  const h = HOST_KEY.exec(text)
  if (!h)
    throw new Error(
      'missing "hostkey: ssh-ed25519 AAAA..." with the bastion public key (ssh-keyscan bastion)',
    )
  const k = KEY.exec(text)
  const body = (k?.[2] ?? '').replace(/\s+/g, '')
  if (!k || !/^[A-Za-z0-9+/]+={0,2}$/.test(body))
    throw new Error('missing the tunnel private key (-----BEGIN ... PRIVATE KEY-----), without a passphrase')
  const type = k[1] ?? ''
  return {
    usuario: d[1] as string,
    host: d[2] as string,
    porta: port,
    hostKey: `${h[1]} ${h[2]}`,
    chave: `-----BEGIN ${type}PRIVATE KEY-----\n${body.match(/.{1,64}/g)?.join('\n')}\n-----END ${type}PRIVATE KEY-----\n`,
  }
}

export function addressWithTunnel(address: string): { endereco: string; item: string | null } {
  let u: URL
  try {
    u = new URL(address)
  } catch {
    return { endereco: address, item: null }
  }
  const item = u.searchParams.get('ssh')
  if (!item) return { endereco: address, item: null }
  u.searchParams.delete('ssh')
  return { endereco: u.toString(), item }
}

export function knownHostLine(t: Pick<SshTunnel, 'host' | 'porta' | 'hostKey'>) {
  return `${t.porta === 22 ? t.host : `[${t.host}]:${t.porta}`} ${t.hostKey}\n`
}

export function sshArguments(
  t: SshTunnel,
  files: { chave: string; conhecidos: string },
  local: number,
  destination: { host: string; porta: number },
) {
  return [
    '-N',
    '-F',
    '/dev/null',
    '-o',
    'BatchMode=yes',
    '-o',
    'StrictHostKeyChecking=yes',
    '-o',
    `UserKnownHostsFile=${files.conhecidos}`,
    '-o',
    'IdentitiesOnly=yes',
    '-o',
    'ExitOnForwardFailure=yes',
    '-o',
    'ServerAliveInterval=10',
    '-o',
    'ConnectTimeout=10',
    '-i',
    files.chave,
    '-p',
    String(t.porta),
    '-L',
    `127.0.0.1:${local}:${destination.host}:${destination.porta}`,
    `${t.usuario}@${t.host}`,
  ]
}

async function freePort(): Promise<number> {
  const s = Bun.listen({ hostname: '127.0.0.1', port: 0, socket: { data() {} } })
  const port = s.port
  s.stop(true)
  return port
}

const accept = (port: number) =>
  new Promise<boolean>((resolve) => {
    const c = connect({ host: '127.0.0.1', port: port })
    c.once('connect', () => {
      c.destroy()
      resolve(true)
    })
    c.once('error', () => resolve(false))
  })

export async function openTunnel(
  t: SshTunnel,
  destination: { host: string; porta: number },
  options: { ssh?: string; esperaMs?: number } = {},
): Promise<{ porta: number; fecha: () => Promise<void> }> {
  const folder = await mkdtemp(join(tmpdir(), 'broto-tunel-'))
  const files = { chave: join(folder, 'chave'), conhecidos: join(folder, 'conhecidos') }
  const clear = () => rm(folder, { recursive: true, force: true })
  try {
    await writeFile(files.chave, t.chave, { mode: 0o600 })
    await chmod(files.chave, 0o600)
    await writeFile(files.conhecidos, knownHostLine(t), { mode: 0o600 })
    const port = await freePort()
    const proc = Bun.spawn([options.ssh ?? 'ssh', ...sshArguments(t, files, port, destination)], {
      stdin: 'ignore',
      stdout: 'ignore',
      stderr: 'pipe',
    })
    const close = async () => {
      proc.kill()
      await proc.exited.catch(() => {})
      await clear()
    }
    const limit = Date.now() + (options.esperaMs ?? 15_000)
    while (Date.now() < limit) {
      if (proc.exitCode !== null) {
        const error = (await new Response(proc.stderr).text()).trim().split('\n').slice(-2).join(' ')
        await clear()
        throw new Error(`the SSH tunnel did not open${error ? `: ${error.slice(0, 300)}` : ''}`)
      }
      if (await accept(port)) return { porta: port, fecha: close }
      await Bun.sleep(100)
    }
    await close()
    throw new Error('the SSH tunnel did not open in time')
  } catch (error) {
    await clear()
    throw error
  }
}

export async function withTunnelIfNeeded<T>(
  address: string,
  itemValue: (name: string) => Promise<string>,
  exec: (address: string) => Promise<T>,
  options: { ssh?: string } = {},
): Promise<T> {
  const { endereco: withoutSsh, item } = addressWithTunnel(address)
  if (!item) return exec(address)
  const t = readSshTunnel(await itemValue(item))
  const u = new URL(withoutSsh)
  const destination = { host: u.hostname, porta: Number(u.port || 5432) }
  const tunnel = await openTunnel(t, destination, options)
  try {
    u.hostname = '127.0.0.1'
    u.port = String(tunnel.porta)
    return await exec(u.toString())
  } finally {
    await tunnel.fecha()
  }
}
