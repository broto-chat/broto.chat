import { createHash, createHmac } from 'node:crypto'

export interface AwsCredential {
  chave: string
  segredo: string
  regiao: string
  papel: string | null
}

const FIELDS = ['aws_access_key_id', 'aws_secret_access_key', 'region', 'role_arn'] as const
const AWS_KEY = /^[A-Z0-9]{16,128}$/
const REGION = /^[a-z]{2}(-[a-z]+)+-\d$/
const ROLE = /^arn:aws[a-z-]*:iam::\d{12}:role\/[\w+=,.@/-]{1,128}$/
export const DURATION_S = 900

export function readAwsCredential(value: string): AwsCredential | null {
  if (!/aws_access_key_id\s*=/i.test(value)) return null
  const findings: Partial<Record<(typeof FIELDS)[number], string>> = {}
  const names = FIELDS.join('|')
  const re = new RegExp(
    `(${names})\\s*=\\s*(.*?)(?=\\s*[;\\n]|\\s+(?:${names})\\s*=|(?:${names})\\s*=|$)`,
    'gi',
  )
  for (const m of value.matchAll(re))
    findings[(m[1] as string).toLowerCase() as (typeof FIELDS)[number]] = (m[2] ?? '').trim()
  const key = findings.aws_access_key_id ?? ''
  const secret = findings.aws_secret_access_key ?? ''
  const region = findings.region || 'us-east-1'
  const role = findings.role_arn || null
  if (!AWS_KEY.test(key)) throw new Error('invalid aws_access_key_id')
  if (secret.length < 16 || /\s/.test(secret)) throw new Error('falta o aws_secret_access_key')
  if (!REGION.test(region)) throw new Error('invalid region, such as us-east-1')
  if (role && !ROLE.test(role))
    throw new Error('invalid role_arn, such as arn:aws:iam::123456789012:role/readonly')
  return { chave: key, segredo: secret, regiao: region, papel: role }
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex')
const hmac = (k: string | Buffer, s: string) => createHmac('sha256', k).update(s).digest()

export function signV4(p: {
  metodo: string
  host: string
  caminho: string
  cabecalhos: Record<string, string>
  corpo: string
  regiao: string
  servico: string
  chave: string
  segredo: string
  quando: Date
}): Record<string, string> {
  const amz = p.quando
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '')
  const day = amz.slice(0, 8)
  const all: Record<string, string> = { ...p.cabecalhos, host: p.host, 'x-amz-date': amz }
  const names = Object.keys(all)
    .map((n) => n.toLowerCase())
    .sort()
  const valueFrom = (n: string) =>
    (Object.entries(all).find(([k]) => k.toLowerCase() === n)?.[1] ?? '').trim().replace(/\s+/g, ' ')
  const signed = names.join(';')
  const canonical = [
    p.metodo,
    p.caminho,
    '',
    ...names.map((n) => `${n}:${valueFrom(n)}`),
    '',
    signed,
    sha(p.corpo),
  ].join('\n')
  const scope = `${day}/${p.regiao}/${p.servico}/aws4_request`
  const text = ['AWS4-HMAC-SHA256', amz, scope, sha(canonical)].join('\n')
  const k = hmac(hmac(hmac(hmac(`AWS4${p.segredo}`, day), p.regiao), p.servico), 'aws4_request')
  const signature = createHmac('sha256', k).update(text).digest('hex')
  return {
    ...all,
    authorization: `AWS4-HMAC-SHA256 Credential=${p.chave}/${scope}, SignedHeaders=${signed}, Signature=${signature}`,
  }
}

const ofXml = (xml: string, tag: string) => new RegExp(`<${tag}>([^<]+)</${tag}>`).exec(xml)?.[1] ?? ''

export interface AwsSession {
  env: Record<string, string>
  expira: number
}

export async function awsSession(
  c: AwsCredential,
  options: { busca?: typeof fetch; agora?: () => Date; sessao?: string } = {},
): Promise<AwsSession> {
  const host = `sts.${c.regiao}.amazonaws.com`
  const parameters = new URLSearchParams(
    c.papel
      ? {
          Action: 'AssumeRole',
          RoleArn: c.papel,
          RoleSessionName: (options.sessao ?? 'broto').replace(/[^\w+=,.@-]/g, '-').slice(0, 64),
          DurationSeconds: String(DURATION_S),
          Version: '2011-06-15',
        }
      : { Action: 'GetSessionToken', DurationSeconds: String(DURATION_S), Version: '2011-06-15' },
  )
  const body = parameters.toString()
  const headers = signV4({
    metodo: 'POST',
    host,
    caminho: '/',
    cabecalhos: { 'content-type': 'application/x-www-form-urlencoded; charset=utf-8' },
    corpo: body,
    regiao: c.regiao,
    servico: 'sts',
    chave: c.chave,
    segredo: c.segredo,
    quando: (options.agora ?? (() => new Date()))(),
  })
  const r = await (options.busca ?? fetch)(`https://${host}/`, {
    method: 'POST',
    headers: headers,
    body: body,
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  })
  const xml = await r.text()
  if (!r.ok) {
    const code = ofXml(xml, 'Code') || String(r.status)
    throw new Error(`AWS refused the temporary credential (${code})`)
  }
  const key = ofXml(xml, 'AccessKeyId')
  const secret = ofXml(xml, 'SecretAccessKey')
  const token = ofXml(xml, 'SessionToken')
  const expire = Date.parse(ofXml(xml, 'Expiration'))
  if (!key || !secret || !token || Number.isNaN(expire))
    throw new Error('AWS answered without the temporary credential')
  return {
    env: {
      AWS_ACCESS_KEY_ID: key,
      AWS_SECRET_ACCESS_KEY: secret,
      AWS_SESSION_TOKEN: token,
      AWS_REGION: c.regiao,
      AWS_DEFAULT_REGION: c.regiao,
    },
    expira: expire,
  }
}

const sessions = new Map<string, AwsSession>()
const MARGIN_MS = 5 * 60_000

export async function awsEnvironment(
  value: string,
  options: { busca?: typeof fetch; agora?: () => Date; sessao?: string } = {},
): Promise<Record<string, string> | null> {
  const c = readAwsCredential(value)
  if (!c) return null
  const key = sha(`${value}\n${options.sessao ?? ''}`)
  const now = (options.agora ?? (() => new Date()))().getTime()
  const saved = sessions.get(key)
  if (saved && saved.expira - now > MARGIN_MS) return saved.env
  const fresh = await awsSession(c, options)
  if (sessions.size > 200) sessions.clear()
  sessions.set(key, fresh)
  return fresh.env
}
