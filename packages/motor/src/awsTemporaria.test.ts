import { describe, expect, test } from 'bun:test'
import { ambienteDaAws, assinaV4, leCredencialAws, sessaoDaAws } from './awsTemporaria'

const CHAVE = 'AKIDEXAMPLE0000000'
const SEGREDO = 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY'
const VALOR = `aws_access_key_id=${CHAVE}\naws_secret_access_key=${SEGREDO}\nregion=sa-east-1`

const resposta = (expira: string) =>
  new Response(
    `<GetSessionTokenResponse><GetSessionTokenResult><Credentials><AccessKeyId>ASIDTEMP</AccessKeyId><SecretAccessKey>segredo-temporario</SecretAccessKey><SessionToken>token-da-sessao</SessionToken><Expiration>${expira}</Expiration></Credentials></GetSessionTokenResult></GetSessionTokenResponse>`,
  )

describe('credencial AWS temporária', () => {
  test('reads the item with or without line breaks, and ignores what is not AWS', () => {
    const c = { chave: CHAVE, segredo: SEGREDO, regiao: 'sa-east-1', papel: null }
    expect(leCredencialAws(VALOR)).toEqual(c)
    expect(leCredencialAws(VALOR.replace(/\n/g, ''))).toEqual(c)
    expect(leCredencialAws(VALOR.replace(/\n/g, '; '))).toEqual(c)
    expect(leCredencialAws(`${VALOR}\nrole_arn=arn:aws:iam::123456789012:role/broto-leitura`)?.papel).toBe(
      'arn:aws:iam::123456789012:role/broto-leitura',
    )
    expect(leCredencialAws('ghs_qualquer_token')).toBeNull()
    expect(() => leCredencialAws(`aws_access_key_id=${CHAVE}`)).toThrow('aws_secret_access_key')
    expect(() => leCredencialAws(`${VALOR}\nrole_arn=arn:aws:iam::1:user/x`)).toThrow('role_arn')
  })

  test('the signature matches the official AWS vector (get-vanilla)', () => {
    const h = assinaV4({
      metodo: 'GET',
      host: 'example.amazonaws.com',
      caminho: '/',
      cabecalhos: {},
      corpo: '',
      regiao: 'us-east-1',
      servico: 'service',
      chave: 'AKIDEXAMPLE',
      segredo: SEGREDO,
      quando: new Date('2015-08-30T12:36:00Z'),
    })
    expect(h.authorization).toBe(
      'AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/service/aws4_request, SignedHeaders=host;x-amz-date, Signature=5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31',
    )
  })

  test("asks the region's STS for the session and returns only the temporary variables", async () => {
    const pedidos: { url: string; corpo: string; auth: string }[] = []
    const busca = (async (url: string | URL | Request, init?: RequestInit) => {
      pedidos.push({
        url: String(url),
        corpo: String(init?.body),
        auth: ((init?.headers ?? {}) as Record<string, string>).authorization ?? '',
      })
      return resposta('2026-12-17T12:15:00Z')
    }) as typeof fetch
    const c = leCredencialAws(`${VALOR}\nrole_arn=arn:aws:iam::123456789012:role/leitura`)
    const s = await sessaoDaAws(c as NonNullable<typeof c>, { busca, sessao: 'broto-Lia' })
    expect(pedidos[0]?.url).toBe('https://sts.sa-east-1.amazonaws.com/')
    expect(pedidos[0]?.corpo).toContain('Action=AssumeRole')
    expect(pedidos[0]?.corpo).toContain('RoleSessionName=broto-Lia')
    expect(pedidos[0]?.corpo).toContain('DurationSeconds=900')
    expect(pedidos[0]?.auth).toContain(`Credential=${CHAVE}/`)
    expect(s.env).toEqual({
      AWS_ACCESS_KEY_ID: 'ASIDTEMP',
      AWS_SECRET_ACCESS_KEY: 'segredo-temporario',
      AWS_SESSION_TOKEN: 'token-da-sessao',
      AWS_REGION: 'sa-east-1',
      AWS_DEFAULT_REGION: 'sa-east-1',
    })
    expect(JSON.stringify(s.env)).not.toContain(SEGREDO)
  })

  test('stores the session until 5 minutes before expiry, and the error says the AWS code', async () => {
    let chamadas = 0
    const busca = (async () => {
      chamadas++
      return resposta('2026-12-17T12:15:00Z')
    }) as unknown as typeof fetch
    const valor = `${VALOR}\n`
    await ambienteDaAws(valor, { busca, agora: () => new Date('2026-12-17T12:00:00Z') })
    await ambienteDaAws(valor, { busca, agora: () => new Date('2026-12-17T12:09:00Z') })
    expect(chamadas).toBe(1)
    await ambienteDaAws(valor, { busca, agora: () => new Date('2026-12-17T12:11:00Z') })
    expect(chamadas).toBe(2)
    expect(await ambienteDaAws('não é aws', { busca })).toBeNull()
    const recusa = (async () =>
      new Response('<ErrorResponse><Error><Code>InvalidClientTokenId</Code></Error></ErrorResponse>', {
        status: 403,
      })) as unknown as typeof fetch
    await expect(ambienteDaAws(`${VALOR}\n\n`, { busca: recusa })).rejects.toThrow('InvalidClientTokenId')
  })
})
