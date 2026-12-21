import type { NuvemDaMaquina } from '@broto/tipos'
import { Falha } from './falha'

export interface PedidoVps {
  nome: string
  regiao: string
  tamanho: string
  cloudInit: string
}

export interface ProvedorNuvem {
  id: NuvemDaMaquina['provedor']
  nome: string
  chave: string
  regioes: { id: string; nome: string }[]
  tamanhos: { id: string; nome: string }[]
  cria(token: string, p: PedidoVps): Promise<{ idExterno: string }>
  ipPublico(token: string, idExterno: string): Promise<string | null>
  apaga(token: string, idExterno: string): Promise<void>
  precoMensalEmDolar(token: string): Promise<Record<string, number>>
}

type Busca = typeof fetch

async function chama(f: Busca, url: string, token: string, init: RequestInit = {}) {
  const r = await f(url, {
    ...init,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...init.headers },
  })
  if (r.status === 404 && init.method === 'DELETE') return null
  if (!r.ok) {
    const corpo = await r.text().catch(() => '')
    let msg = corpo
    try {
      const j = JSON.parse(corpo) as { message?: string; error?: { message?: string } }
      msg = j.error?.message ?? j.message ?? corpo
    } catch {}
    throw new Falha('the provider refused ({status}): {message}', {
      status: r.status,
      message: msg.slice(0, 200),
    })
  }
  return r.status === 204 ? null : await r.json()
}

export const nomeDeHost = (nome: string, id: string) =>
  `broto-${
    nome
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 30) || 'maquina'
  }-${id.slice(-6).toLowerCase()}`

export function criaNuvens(f: Busca = fetch): ProvedorNuvem[] {
  const DO = 'https://api.digitalocean.com/v2'
  const HZ = 'https://api.hetzner.cloud/v1'
  return [
    {
      id: 'digitalocean',
      nome: 'DigitalOcean',
      chave: 'DIGITALOCEAN_TOKEN',
      regioes: [
        { id: 'nyc3', nome: 'Nova York' },
        { id: 'sfo3', nome: 'San Francisco' },
        { id: 'ams3', nome: 'Amsterdam' },
        { id: 'fra1', nome: 'Frankfurt' },
        { id: 'sgp1', nome: 'Singapura' },
      ],
      tamanhos: [
        { id: 's-2vcpu-4gb', nome: '2 CPUs · 4 GB' },
        { id: 's-4vcpu-8gb', nome: '4 CPUs · 8 GB' },
      ],
      async cria(token, p) {
        const j = (await chama(f, `${DO}/droplets`, token, {
          method: 'POST',
          body: JSON.stringify({
            name: p.nome,
            region: p.regiao,
            size: p.tamanho,
            image: 'ubuntu-24-04-x64',
            user_data: p.cloudInit,
            tags: ['broto-chat'],
          }),
        })) as { droplet: { id: number } }
        return { idExterno: String(j.droplet.id) }
      },
      async ipPublico(token, id) {
        const j = (await chama(f, `${DO}/droplets/${id}`, token)) as {
          droplet: { networks: { v4: { ip_address: string; type: string }[] } }
        }
        return j.droplet.networks.v4.find((n) => n.type === 'public')?.ip_address ?? null
      },
      async apaga(token, id) {
        await chama(f, `${DO}/droplets/${id}`, token, { method: 'DELETE' })
      },
      async precoMensalEmDolar(token) {
        const j = (await chama(f, `${DO}/sizes?per_page=200`, token)) as {
          sizes?: { slug: string; price_monthly: number }[]
        }
        return Object.fromEntries((j.sizes ?? []).map((x) => [x.slug, Number(x.price_monthly)]))
      },
    },
    {
      id: 'hetzner',
      nome: 'Hetzner',
      chave: 'HCLOUD_TOKEN',
      regioes: [
        { id: 'ash', nome: 'Ashburn (EUA)' },
        { id: 'hil', nome: 'Hillsboro (EUA)' },
        { id: 'nbg1', nome: 'Nuremberg' },
        { id: 'fsn1', nome: 'Falkenstein' },
        { id: 'hel1', nome: 'Helsinque' },
      ],
      tamanhos: [
        { id: 'cpx21', nome: '3 CPUs · 4 GB' },
        { id: 'cpx31', nome: '4 CPUs · 8 GB' },
      ],
      async cria(token, p) {
        const j = (await chama(f, `${HZ}/servers`, token, {
          method: 'POST',
          body: JSON.stringify({
            name: p.nome,
            location: p.regiao,
            server_type: p.tamanho,
            image: 'ubuntu-24.04',
            user_data: p.cloudInit,
            labels: { 'broto-chat': 'maquina' },
          }),
        })) as { server: { id: number } }
        return { idExterno: String(j.server.id) }
      },
      async ipPublico(token, id) {
        const j = (await chama(f, `${HZ}/servers/${id}`, token)) as {
          server: { public_net: { ipv4: { ip: string } | null } }
        }
        return j.server.public_net.ipv4?.ip ?? null
      },
      async apaga(token, id) {
        await chama(f, `${HZ}/servers/${id}`, token, { method: 'DELETE' })
      },
      async precoMensalEmDolar(token) {
        const j = (await chama(f, `${HZ}/server_types?per_page=50`, token)) as {
          server_types?: { name: string; prices: { price_monthly: { gross: string } }[] }[]
        }
        const menorEntreRegioes = (x: { prices: { price_monthly: { gross: string } }[] }) =>
          Math.min(...x.prices.map((p) => Number(p.price_monthly.gross)).filter(Number.isFinite))
        return Object.fromEntries((j.server_types ?? []).map((x) => [x.name, menorEntreRegioes(x)]))
      },
    },
  ]
}

export const cloudInitDaVps = (servidor: string, token: string) => `#!/bin/sh
set -e
curl -fsSL ${servidor}/api/maquina/instalar.sh | BROTO_PASTA=/opt/broto-maquina sh -s -- --token ${token} --tela --dev --servico
`
