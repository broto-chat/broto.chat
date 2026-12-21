import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export interface TunelSsh {
  usuario: string
  host: string
  porta: number
  hostKey: string
  chave: string
}

const DESTINO =
  /^ssh:\/\/([A-Za-z0-9][A-Za-z0-9._-]{0,63})@([A-Za-z0-9][A-Za-z0-9.-]{0,252}?)(?::(\d{1,5}))?(?=\s|hostkey:|$)/i
const HOST_KEY =
  /hostkey:\s*(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp(?:256|384|521))\s+([A-Za-z0-9+/]{20,}={0,2})/i
const CHAVE = /-----BEGIN ([A-Z ]*)PRIVATE KEY-----([\s\S]*?)-----END \1PRIVATE KEY-----/

export function leTunelSsh(valor: string): TunelSsh {
  const texto = valor.trim()
  const d = DESTINO.exec(texto)
  if (!d) throw new Error('the tunnel starts with ssh://user@bastion:22')
  const porta = Number(d[3] ?? 22)
  if (!Number.isInteger(porta) || porta < 1 || porta > 65_535) throw new Error('the bastion port is invalid')
  const h = HOST_KEY.exec(texto)
  if (!h)
    throw new Error(
      'missing "hostkey: ssh-ed25519 AAAA..." with the bastion public key (ssh-keyscan bastion)',
    )
  const k = CHAVE.exec(texto)
  const corpo = (k?.[2] ?? '').replace(/\s+/g, '')
  if (!k || !/^[A-Za-z0-9+/]+={0,2}$/.test(corpo))
    throw new Error('missing the tunnel private key (-----BEGIN ... PRIVATE KEY-----), without a passphrase')
  const tipo = k[1] ?? ''
  return {
    usuario: d[1] as string,
    host: d[2] as string,
    porta,
    hostKey: `${h[1]} ${h[2]}`,
    chave: `-----BEGIN ${tipo}PRIVATE KEY-----\n${corpo.match(/.{1,64}/g)?.join('\n')}\n-----END ${tipo}PRIVATE KEY-----\n`,
  }
}

export function enderecoComTunel(endereco: string): { endereco: string; item: string | null } {
  let u: URL
  try {
    u = new URL(endereco)
  } catch {
    return { endereco, item: null }
  }
  const item = u.searchParams.get('ssh')
  if (!item) return { endereco, item: null }
  u.searchParams.delete('ssh')
  return { endereco: u.toString(), item }
}

export function linhaDeHostConhecido(t: Pick<TunelSsh, 'host' | 'porta' | 'hostKey'>) {
  return `${t.porta === 22 ? t.host : `[${t.host}]:${t.porta}`} ${t.hostKey}\n`
}

export function argumentosDoSsh(
  t: TunelSsh,
  arquivos: { chave: string; conhecidos: string },
  local: number,
  destino: { host: string; porta: number },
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
    `UserKnownHostsFile=${arquivos.conhecidos}`,
    '-o',
    'IdentitiesOnly=yes',
    '-o',
    'ExitOnForwardFailure=yes',
    '-o',
    'ServerAliveInterval=10',
    '-o',
    'ConnectTimeout=10',
    '-i',
    arquivos.chave,
    '-p',
    String(t.porta),
    '-L',
    `127.0.0.1:${local}:${destino.host}:${destino.porta}`,
    `${t.usuario}@${t.host}`,
  ]
}

async function portaLivre(): Promise<number> {
  const s = Bun.listen({ hostname: '127.0.0.1', port: 0, socket: { data() {} } })
  const porta = s.port
  s.stop(true)
  return porta
}

const aceita = (porta: number) =>
  new Promise<boolean>((resolve) => {
    const c = connect({ host: '127.0.0.1', port: porta })
    c.once('connect', () => {
      c.destroy()
      resolve(true)
    })
    c.once('error', () => resolve(false))
  })

export async function abreTunel(
  t: TunelSsh,
  destino: { host: string; porta: number },
  opcoes: { ssh?: string; esperaMs?: number } = {},
): Promise<{ porta: number; fecha: () => Promise<void> }> {
  const pasta = await mkdtemp(join(tmpdir(), 'broto-tunel-'))
  const arquivos = { chave: join(pasta, 'chave'), conhecidos: join(pasta, 'conhecidos') }
  const limpa = () => rm(pasta, { recursive: true, force: true })
  try {
    await writeFile(arquivos.chave, t.chave, { mode: 0o600 })
    await chmod(arquivos.chave, 0o600)
    await writeFile(arquivos.conhecidos, linhaDeHostConhecido(t), { mode: 0o600 })
    const porta = await portaLivre()
    const proc = Bun.spawn([opcoes.ssh ?? 'ssh', ...argumentosDoSsh(t, arquivos, porta, destino)], {
      stdin: 'ignore',
      stdout: 'ignore',
      stderr: 'pipe',
    })
    const fecha = async () => {
      proc.kill()
      await proc.exited.catch(() => {})
      await limpa()
    }
    const limite = Date.now() + (opcoes.esperaMs ?? 15_000)
    while (Date.now() < limite) {
      if (proc.exitCode !== null) {
        const erro = (await new Response(proc.stderr).text()).trim().split('\n').slice(-2).join(' ')
        await limpa()
        throw new Error(`the SSH tunnel did not open${erro ? `: ${erro.slice(0, 300)}` : ''}`)
      }
      if (await aceita(porta)) return { porta, fecha }
      await Bun.sleep(100)
    }
    await fecha()
    throw new Error('the SSH tunnel did not open in time')
  } catch (erro) {
    await limpa()
    throw erro
  }
}

export async function comTunelSePreciso<T>(
  endereco: string,
  valorDoItem: (nome: string) => Promise<string>,
  roda: (endereco: string) => Promise<T>,
  opcoes: { ssh?: string } = {},
): Promise<T> {
  const { endereco: semSsh, item } = enderecoComTunel(endereco)
  if (!item) return roda(endereco)
  const t = leTunelSsh(await valorDoItem(item))
  const u = new URL(semSsh)
  const destino = { host: u.hostname, porta: Number(u.port || 5432) }
  const tunel = await abreTunel(t, destino, opcoes)
  try {
    u.hostname = '127.0.0.1'
    u.port = String(tunel.porta)
    return await roda(u.toString())
  } finally {
    await tunel.fecha()
  }
}
