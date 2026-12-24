import { describe, expect, test } from 'bun:test'
import { awsEnvironment, awsSession, readAwsCredential, signV4 } from './temporaryAws'

const KEY = 'AKIDEXAMPLE0000000'
const SECRET = 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY'
const VALUE = `aws_access_key_id=${KEY}\naws_secret_access_key=${SECRET}\nregion=sa-east-1`

const response = (expire: string) =>
  new Response(
    `<GetSessionTokenResponse><GetSessionTokenResult><Credentials><AccessKeyId>ASIDTEMP</AccessKeyId><SecretAccessKey>segredo-temporario</SecretAccessKey><SessionToken>token-da-sessao</SessionToken><Expiration>${expire}</Expiration></Credentials></GetSessionTokenResult></GetSessionTokenResponse>`,
  )

describe('credencial AWS temporária', () => {
  test('reads the item with or without line breaks, and ignores what is not AWS', () => {
    const c = { chave: KEY, segredo: SECRET, regiao: 'sa-east-1', papel: null }
    expect(readAwsCredential(VALUE)).toEqual(c)
    expect(readAwsCredential(VALUE.replace(/\n/g, ''))).toEqual(c)
    expect(readAwsCredential(VALUE.replace(/\n/g, '; '))).toEqual(c)
    expect(readAwsCredential(`${VALUE}\nrole_arn=arn:aws:iam::123456789012:role/broto-leitura`)?.papel).toBe(
      'arn:aws:iam::123456789012:role/broto-leitura',
    )
    expect(readAwsCredential('ghs_qualquer_token')).toBeNull()
    expect(() => readAwsCredential(`aws_access_key_id=${KEY}`)).toThrow('aws_secret_access_key')
    expect(() => readAwsCredential(`${VALUE}\nrole_arn=arn:aws:iam::1:user/x`)).toThrow('role_arn')
  })

  test('the signature matches the official AWS vector (get-vanilla)', () => {
    const h = signV4({
      metodo: 'GET',
      host: 'example.amazonaws.com',
      caminho: '/',
      cabecalhos: {},
      corpo: '',
      regiao: 'us-east-1',
      servico: 'service',
      chave: 'AKIDEXAMPLE',
      segredo: SECRET,
      quando: new Date('2015-08-30T12:36:00Z'),
    })
    expect(h.authorization).toBe(
      'AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/service/aws4_request, SignedHeaders=host;x-amz-date, Signature=5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31',
    )
  })

  test("asks the region's STS for the session and returns only the temporary variables", async () => {
    const requests: { url: string; corpo: string; auth: string }[] = []
    const search = (async (url: string | URL | Request, init?: RequestInit) => {
      requests.push({
        url: String(url),
        corpo: String(init?.body),
        auth: ((init?.headers ?? {}) as Record<string, string>).authorization ?? '',
      })
      return response('2026-12-17T12:15:00Z')
    }) as typeof fetch
    const c = readAwsCredential(`${VALUE}\nrole_arn=arn:aws:iam::123456789012:role/leitura`)
    const s = await awsSession(c as NonNullable<typeof c>, { busca: search, sessao: 'broto-Lia' })
    expect(requests[0]?.url).toBe('https://sts.sa-east-1.amazonaws.com/')
    expect(requests[0]?.corpo).toContain('Action=AssumeRole')
    expect(requests[0]?.corpo).toContain('RoleSessionName=broto-Lia')
    expect(requests[0]?.corpo).toContain('DurationSeconds=900')
    expect(requests[0]?.auth).toContain(`Credential=${KEY}/`)
    expect(s.env).toEqual({
      AWS_ACCESS_KEY_ID: 'ASIDTEMP',
      AWS_SECRET_ACCESS_KEY: 'segredo-temporario',
      AWS_SESSION_TOKEN: 'token-da-sessao',
      AWS_REGION: 'sa-east-1',
      AWS_DEFAULT_REGION: 'sa-east-1',
    })
    expect(JSON.stringify(s.env)).not.toContain(SECRET)
  })

  test('stores the session until 5 minutes before expiry, and the error says the AWS code', async () => {
    let calls = 0
    const search = (async () => {
      calls++
      return response('2026-12-17T12:15:00Z')
    }) as unknown as typeof fetch
    const value = `${VALUE}\n`
    await awsEnvironment(value, { busca: search, agora: () => new Date('2026-12-17T12:00:00Z') })
    await awsEnvironment(value, { busca: search, agora: () => new Date('2026-12-17T12:09:00Z') })
    expect(calls).toBe(1)
    await awsEnvironment(value, { busca: search, agora: () => new Date('2026-12-17T12:11:00Z') })
    expect(calls).toBe(2)
    expect(await awsEnvironment('não é aws', { busca: search })).toBeNull()
    const reject = (async () =>
      new Response('<ErrorResponse><Error><Code>InvalidClientTokenId</Code></Error></ErrorResponse>', {
        status: 403,
      })) as unknown as typeof fetch
    await expect(awsEnvironment(`${VALUE}\n\n`, { busca: reject })).rejects.toThrow('InvalidClientTokenId')
  })
})
