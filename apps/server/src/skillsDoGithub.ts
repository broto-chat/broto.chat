import {
  ATTACHMENT_LIMITS,
  acceptedAttachment,
  filterAttachments,
  ofSkillMd,
  type ReadSkill,
  type SkillAttachment,
} from '@broto/tipos'
import { Falha } from './falha'

const API = 'https://api.github.com'
const CRU = 'https://raw.githubusercontent.com'
export const MAX_SKILLS_POR_LINK = 50
const MAX_ANEXOS_POR_LINK = 150
const MAX_BYTES = 60_000
const NOME_GH = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,99})$/

export interface LinkDoGithub {
  dono: string
  repo: string
  ref: string
  caminho: string
}

export function leLinkDoGithub(texto: string): LinkDoGithub | null {
  let u: URL
  try {
    u = new URL(/^https?:\/\//i.test(texto.trim()) ? texto.trim() : `https://${texto.trim()}`)
  } catch {
    return null
  }
  const host = u.hostname.toLowerCase()
  const partes = u.pathname.split('/').filter(Boolean).map(decodeURIComponent)
  let dono: string | undefined
  let repo: string | undefined
  let ref = ''
  let resto: string[] = []
  if (host === 'github.com' || host === 'www.github.com') {
    ;[dono, repo] = partes
    if (partes[2] === 'tree' || partes[2] === 'blob') {
      ref = partes[3] ?? ''
      resto = partes.slice(4)
    } else if (partes.length > 2) return null
  } else if (host === 'raw.githubusercontent.com') {
    ;[dono, repo, ref = ''] = partes
    resto = partes.slice(3)
    if (!ref) return null
  } else return null
  repo = repo?.replace(/\.git$/, '')
  if (!dono || !repo || !NOME_GH.test(dono) || !NOME_GH.test(repo)) return null
  if (ref && !/^[\w./-]{1,200}$/.test(ref)) return null
  if (resto.some((p) => p.split(/[/\\]/).some((q) => q === '..' || q === '.'))) return null
  return { dono, repo, ref, caminho: resto.join('/') }
}

export interface SkillAchada extends ReadSkill {
  caminho: string
  anexos: SkillAttachment[]
}

export interface Achados {
  fonte: string
  skills: SkillAchada[]
  falhas: { caminho: string; motivo: string }[]
  cortadas: number
}

type Busca = typeof fetch

export class CotaDoGithub extends Error {
  constructor() {
    super('GitHub is limiting queries right now; try again shortly')
  }
}

export class NaoAchouNoGithub extends Error {
  constructor(comToken: boolean) {
    super(
      comToken
        ? "could not find that repository or path, not even with the team's GitHub app: give it access to the repository"
        : 'could not find that repository or path; if it is private, connect the GitHub app to the team with access to it',
    )
  }
}

const pede = async (
  busca: Busca,
  url: string,
  tipo: 'json' | 'texto',
  token: string | null,
  max = MAX_BYTES,
) => {
  const r = await busca(url, {
    headers: {
      'user-agent': 'broto.chat',
      accept: tipo === 'json' ? 'application/vnd.github+json' : '*/*',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    signal: AbortSignal.timeout(15_000),
    redirect: 'error',
  })
  if (r.status === 404) throw new NaoAchouNoGithub(Boolean(token))
  if (r.status === 403 || r.status === 429) throw new CotaDoGithub()
  if (!r.ok) throw new Error(`o GitHub respondeu ${r.status}`)
  if (tipo === 'json') return (await r.json()) as unknown
  const texto = await r.text()
  if (texto.length > max) throw new Falha('the file is larger than {max} KB', { max: max / 1000 })
  return texto
}

const enc = (s: string) => s.split('/').map(encodeURIComponent).join('/')

export async function arquivosDoGithub(
  link: LinkDoGithub,
  aceitaCaminhoRelativo: (caminho: string) => boolean,
  maxArquivos: number,
  busca: Busca = fetch,
  token: string | null = null,
): Promise<{
  fonte: string
  arquivos: { caminho: string; conteudo: string }[]
  falhas: { caminho: string; motivo: string }[]
  cortadas: number
  cota: boolean
}> {
  const base = `${link.dono}/${link.repo}`
  let ref = link.ref
  if (!ref) {
    const info = (await pede(busca, `${API}/repos/${enc(base)}`, 'json', token)) as {
      default_branch?: unknown
    }
    ref = typeof info.default_branch === 'string' ? info.default_branch : 'main'
  }
  let caminhos: string[]
  if (/\.(md|json)$/i.test(link.caminho)) caminhos = aceitaCaminhoRelativo(link.caminho) ? [link.caminho] : []
  else {
    const arvore = (await pede(
      busca,
      `${API}/repos/${enc(base)}/git/trees/${enc(ref)}?recursive=1`,
      'json',
      token,
    )) as {
      tree?: { path?: unknown; type?: unknown }[]
    }
    const dentro = link.caminho ? `${link.caminho.replace(/\/$/, '')}/` : ''
    caminhos = (arvore.tree ?? [])
      .filter((n) => n.type === 'blob' && typeof n.path === 'string')
      .map((n) => n.path as string)
      .filter((p) => !dentro || p.startsWith(dentro))
      .map((p) => p.slice(dentro.length))
      .filter(aceitaCaminhoRelativo)
      .map((p) => dentro + p)
      .sort()
  }
  const fonte = `github.com/${base}${link.caminho ? `/${link.caminho}` : ''}`
  const arquivos: { caminho: string; conteudo: string }[] = []
  const falhas: { caminho: string; motivo: string }[] = []
  const dentro =
    link.caminho && !/\.(md|json)$/i.test(link.caminho) ? `${link.caminho.replace(/\/$/, '')}/` : ''
  let cota = false
  for (const caminho of caminhos.slice(0, maxArquivos)) {
    try {
      const conteudo = (await pede(
        busca,
        `${CRU}/${enc(base)}/${enc(ref)}/${enc(caminho)}`,
        'texto',
        token,
        ATTACHMENT_LIMITS.bytes,
      )) as string
      arquivos.push({ caminho: caminho.slice(dentro.length), conteudo })
    } catch (erro) {
      falhas.push({ caminho, motivo: (erro as Error).message })
      if (erro instanceof CotaDoGithub) {
        if (!arquivos.length) throw erro
        cota = true
        break
      }
    }
  }
  return { fonte, arquivos, falhas, cortadas: Math.max(0, caminhos.length - maxArquivos), cota }
}

export async function achaSkills(
  link: LinkDoGithub,
  busca: Busca = fetch,
  token: string | null = null,
): Promise<Achados> {
  const base = `${link.dono}/${link.repo}`
  let ref = link.ref
  if (!ref) {
    const info = (await pede(busca, `${API}/repos/${enc(base)}`, 'json', token)) as {
      default_branch?: unknown
    }
    ref = typeof info.default_branch === 'string' ? info.default_branch : 'main'
  }
  const umArquivo = /\.md$/i.test(link.caminho)
  const blobs = await arvoreDe(busca, base, ref, token).catch((erro) => {
    if (umArquivo) return []
    throw erro
  })
  const dentro = link.caminho ? `${link.caminho.replace(/\/$/, '')}/` : ''
  const caminhos = umArquivo
    ? [link.caminho]
    : blobs
        .map((b) => b.caminho)
        .filter((p) => (!dentro || p.startsWith(dentro)) && /(^|\/)SKILL\.md$/i.test(p))
        .sort()
  const fonte = `github.com/${base}${link.caminho ? `/${link.caminho}` : ''}`
  if (caminhos.length === 0) return { fonte, skills: [], falhas: [], cortadas: 0 }
  const cortadas = Math.max(0, caminhos.length - MAX_SKILLS_POR_LINK)
  const pastas = blobs.filter((b) => /(^|\/)SKILL\.md$/i.test(b.caminho)).map((b) => pastaDe(b.caminho))
  const skills: SkillAchada[] = []
  const falhas: Achados['falhas'] = []
  const cru = (caminho: string, max?: number) =>
    pede(busca, `${CRU}/${enc(base)}/${enc(ref)}/${enc(caminho)}`, 'texto', token, max) as Promise<string>
  let leituras = 0
  for (const caminho of caminhos.slice(0, MAX_SKILLS_POR_LINK)) {
    try {
      const lida = ofSkillMd(await cru(caminho))
      const pasta = pastaDe(caminho)
      const lidos: SkillAttachment[] = []
      for (const b of blobs) {
        const relativo = b.caminho.slice(pasta.length)
        if (!b.caminho.startsWith(pasta) || b.caminho === caminho || !acceptedAttachment(relativo)) continue
        if (pastas.some((o) => o !== pasta && o.startsWith(pasta) && b.caminho.startsWith(o))) continue
        if (b.tamanho > ATTACHMENT_LIMITS.bytes || leituras >= MAX_ANEXOS_POR_LINK) {
          falhas.push({
            caminho: b.caminho,
            motivo: 'left out: too large or past the link limit',
          })
          continue
        }
        leituras++
        try {
          lidos.push({ caminho: relativo, conteudo: await cru(b.caminho, ATTACHMENT_LIMITS.bytes) })
        } catch (erro) {
          falhas.push({ caminho: b.caminho, motivo: (erro as Error).message })
        }
      }
      const { aceitos, fora } = filterAttachments(lidos)
      for (const f of fora) falhas.push({ caminho: pasta + f.caminho, motivo: f.motivo })
      skills.push({ ...lida, caminho, anexos: aceitos })
    } catch (erro) {
      falhas.push({ caminho, motivo: (erro as Error).message })
    }
  }
  return { fonte, skills, falhas, cortadas }
}

const pastaDe = (caminho: string) => caminho.slice(0, caminho.lastIndexOf('/') + 1)

async function arvoreDe(busca: Busca, base: string, ref: string, token: string | null) {
  const arvore = (await pede(
    busca,
    `${API}/repos/${enc(base)}/git/trees/${enc(ref)}?recursive=1`,
    'json',
    token,
  )) as { tree?: { path?: unknown; type?: unknown; size?: unknown }[] }
  return (arvore.tree ?? [])
    .filter((n) => n.type === 'blob' && typeof n.path === 'string')
    .map((n) => ({ caminho: n.path as string, tamanho: typeof n.size === 'number' ? n.size : 0 }))
}

export async function comTokenSePreciso<T>(
  ler: (token: string | null) => Promise<T>,
  token: () => Promise<string | null>,
): Promise<T & { comAppDoGithub: boolean }> {
  try {
    return { ...(await ler(null)), comAppDoGithub: false }
  } catch (erro) {
    if (!(erro instanceof NaoAchouNoGithub || erro instanceof CotaDoGithub)) throw erro
    const t = await token().catch(() => null)
    if (!t) throw erro
    return { ...(await ler(t)), comAppDoGithub: true }
  }
}
