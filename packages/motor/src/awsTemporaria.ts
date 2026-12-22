import { createHash, createHmac } from 'node:crypto'

export interface CredencialAws {
  chave: string
  segredo: string
  regiao: string
  papel: string | null
}

const CAMPOS = ['aws_access_key_id', 'aws_secret_access_key', 'region', 'role_arn'] as const
const CHAVE_AWS = /^[A-Z0-9]{16,128}$/
const REGIAO = /^[a-z]{2}(-[a-z]+)+-\d$/
const PAPEL = /^arn:aws[a-z-]*:iam::\d{12}:role\/[\w+=,.@/-]{1,128}$/
export const DURACAO_S = 900

export function leCredencialAws(valor: string): CredencialAws | null {
  if (!/aws_access_key_id\s*=/i.test(valor)) return null
  const achados: Partial<Record<(typeof CAMPOS)[number], string>> = {}
  const nomes = CAMPOS.join('|')
  const re = new RegExp(
    `(${nomes})\\s*=\\s*(.*?)(?=\\s*[;\\n]|\\s+(?:${nomes})\\s*=|(?:${nomes})\\s*=|$)`,
    'gi',
  )
  for (const m of valor.matchAll(re))
    achados[(m[1] as string).toLowerCase() as (typeof CAMPOS)[number]] = (m[2] ?? '').trim()
  const chave = achados.aws_access_key_id ?? ''
  const segredo = achados.aws_secret_access_key ?? ''
  const regiao = achados.region || 'us-east-1'
  const papel = achados.role_arn || null
  if (!CHAVE_AWS.test(chave)) throw new Error('invalid aws_access_key_id')
  if (segredo.length < 16 || /\s/.test(segredo)) throw new Error('falta o aws_secret_access_key')
  if (!REGIAO.test(regiao)) throw new Error('invalid region, such as us-east-1')
  if (papel && !PAPEL.test(papel))
    throw new Error('invalid role_arn, such as arn:aws:iam::123456789012:role/readonly')
  return { chave, segredo, regiao, papel }
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex')
const hmac = (k: string | Buffer, s: string) => createHmac('sha256', k).update(s).digest()

export function assinaV4(p: {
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
  const dia = amz.slice(0, 8)
  const todos: Record<string, string> = { ...p.cabecalhos, host: p.host, 'x-amz-date': amz }
  const nomes = Object.keys(todos)
    .map((n) => n.toLowerCase())
    .sort()
  const valorDe = (n: string) =>
    (Object.entries(todos).find(([k]) => k.toLowerCase() === n)?.[1] ?? '').trim().replace(/\s+/g, ' ')
  const assinados = nomes.join(';')
  const canonica = [
    p.metodo,
    p.caminho,
    '',
    ...nomes.map((n) => `${n}:${valorDe(n)}`),
    '',
    assinados,
    sha(p.corpo),
  ].join('\n')
  const escopo = `${dia}/${p.regiao}/${p.servico}/aws4_request`
  const texto = ['AWS4-HMAC-SHA256', amz, escopo, sha(canonica)].join('\n')
  const k = hmac(hmac(hmac(hmac(`AWS4${p.segredo}`, dia), p.regiao), p.servico), 'aws4_request')
  const assinatura = createHmac('sha256', k).update(texto).digest('hex')
  return {
    ...todos,
    authorization: `AWS4-HMAC-SHA256 Credential=${p.chave}/${escopo}, SignedHeaders=${assinados}, Signature=${assinatura}`,
  }
}

const doXml = (xml: string, tag: string) => new RegExp(`<${tag}>([^<]+)</${tag}>`).exec(xml)?.[1] ?? ''

export interface SessaoAws {
  env: Record<string, string>
  expira: number
}

export async function sessaoDaAws(
  c: CredencialAws,
  opcoes: { busca?: typeof fetch; agora?: () => Date; sessao?: string } = {},
): Promise<SessaoAws> {
  const host = `sts.${c.regiao}.amazonaws.com`
  const parametros = new URLSearchParams(
    c.papel
      ? {
          Action: 'AssumeRole',
          RoleArn: c.papel,
          RoleSessionName: (opcoes.sessao ?? 'broto').replace(/[^\w+=,.@-]/g, '-').slice(0, 64),
          DurationSeconds: String(DURACAO_S),
          Version: '2011-06-15',
        }
      : { Action: 'GetSessionToken', DurationSeconds: String(DURACAO_S), Version: '2011-06-15' },
  )
  const corpo = parametros.toString()
  const cabecalhos = assinaV4({
    metodo: 'POST',
    host,
    caminho: '/',
    cabecalhos: { 'content-type': 'application/x-www-form-urlencoded; charset=utf-8' },
    corpo,
    regiao: c.regiao,
    servico: 'sts',
    chave: c.chave,
    segredo: c.segredo,
    quando: (opcoes.agora ?? (() => new Date()))(),
  })
  const r = await (opcoes.busca ?? fetch)(`https://${host}/`, {
    method: 'POST',
    headers: cabecalhos,
    body: corpo,
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  })
  const xml = await r.text()
  if (!r.ok) {
    const codigo = doXml(xml, 'Code') || String(r.status)
    throw new Error(`AWS refused the temporary credential (${codigo})`)
  }
  const chave = doXml(xml, 'AccessKeyId')
  const segredo = doXml(xml, 'SecretAccessKey')
  const token = doXml(xml, 'SessionToken')
  const expira = Date.parse(doXml(xml, 'Expiration'))
  if (!chave || !segredo || !token || Number.isNaN(expira))
    throw new Error('AWS answered without the temporary credential')
  return {
    env: {
      AWS_ACCESS_KEY_ID: chave,
      AWS_SECRET_ACCESS_KEY: segredo,
      AWS_SESSION_TOKEN: token,
      AWS_REGION: c.regiao,
      AWS_DEFAULT_REGION: c.regiao,
    },
    expira,
  }
}

const sessoes = new Map<string, SessaoAws>()
const MARGEM_MS = 5 * 60_000

export async function ambienteDaAws(
  valor: string,
  opcoes: { busca?: typeof fetch; agora?: () => Date; sessao?: string } = {},
): Promise<Record<string, string> | null> {
  const c = leCredencialAws(valor)
  if (!c) return null
  const chave = sha(`${valor}\n${opcoes.sessao ?? ''}`)
  const agora = (opcoes.agora ?? (() => new Date()))().getTime()
  const guardada = sessoes.get(chave)
  if (guardada && guardada.expira - agora > MARGEM_MS) return guardada.env
  const nova = await sessaoDaAws(c, opcoes)
  if (sessoes.size > 200) sessoes.clear()
  sessoes.set(chave, nova)
  return nova.env
}
