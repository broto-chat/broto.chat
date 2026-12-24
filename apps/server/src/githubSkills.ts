import {
  ATTACHMENT_LIMITS,
  acceptedAttachment,
  filterAttachments,
  ofSkillMd,
  type ReadSkill,
  type SkillAttachment,
} from '@broto/types'
import { Failure } from './failure'

const API = 'https://api.github.com'
const RAW = 'https://raw.githubusercontent.com'
export const MAX_SKILLS_PER_LINK = 50
const MAX_ATTACHMENTS_PER_LINK = 150
const MAX_BYTES = 60_000
const GH_NAME = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,99})$/

export interface GithubLink {
  dono: string
  repo: string
  ref: string
  caminho: string
}

export function readGithubLink(text: string): GithubLink | null {
  let u: URL
  try {
    u = new URL(/^https?:\/\//i.test(text.trim()) ? text.trim() : `https://${text.trim()}`)
  } catch {
    return null
  }
  const host = u.hostname.toLowerCase()
  const parts = u.pathname.split('/').filter(Boolean).map(decodeURIComponent)
  let owner: string | undefined
  let repo: string | undefined
  let ref = ''
  let rest: string[] = []
  if (host === 'github.com' || host === 'www.github.com') {
    ;[owner, repo] = parts
    if (parts[2] === 'tree' || parts[2] === 'blob') {
      ref = parts[3] ?? ''
      rest = parts.slice(4)
    } else if (parts.length > 2) return null
  } else if (host === 'raw.githubusercontent.com') {
    ;[owner, repo, ref = ''] = parts
    rest = parts.slice(3)
    if (!ref) return null
  } else return null
  repo = repo?.replace(/\.git$/, '')
  if (!owner || !repo || !GH_NAME.test(owner) || !GH_NAME.test(repo)) return null
  if (ref && !/^[\w./-]{1,200}$/.test(ref)) return null
  if (ref.split('/').some((p) => p === '..' || p === '.')) return null
  if (rest.some((p) => p.split(/[/\\]/).some((q) => q === '..' || q === '.'))) return null
  return { dono: owner, repo, ref, caminho: rest.join('/') }
}

export interface FoundSkill extends ReadSkill {
  caminho: string
  texto: string
  anexos: SkillAttachment[]
}

export type ChosenFiles = ReadonlyMap<string, ReadonlySet<string>>

export interface Findings {
  repositorio: string
  fonte: string
  skills: FoundSkill[]
  falhas: { caminho: string; motivo: string }[]
  cortadas: number
  sha: string
}

type Search = typeof fetch

export class GithubQuota extends Error {
  constructor() {
    super('GitHub is limiting queries right now; try again shortly')
  }
}

export class GithubNotFound extends Error {
  constructor(withToken: boolean) {
    super(
      withToken
        ? "could not find that repository or path, not even with the team's GitHub app: give it access to the repository"
        : 'could not find that repository or path; if it is private, connect the GitHub app to the team with access to it',
    )
  }
}

const request = async (
  search: Search,
  url: string,
  type: 'json' | 'texto',
  token: string | null,
  max = MAX_BYTES,
) => {
  const r = await search(url, {
    headers: {
      'user-agent': 'broto.chat',
      accept: type === 'json' ? 'application/vnd.github+json' : '*/*',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    signal: AbortSignal.timeout(15_000),
    redirect: 'error',
  })
  if (r.status === 404) throw new GithubNotFound(Boolean(token))
  if (r.status === 403 || r.status === 429) throw new GithubQuota()
  if (!r.ok) throw new Error(`o GitHub respondeu ${r.status}`)
  if (type === 'json') return (await r.json()) as unknown
  const text = await r.text()
  if (text.length > max) throw new Failure('the file is larger than {max} KB', { max: max / 1000 })
  return text
}

const enc = (s: string) => s.split('/').map(encodeURIComponent).join('/')

export async function githubFiles(
  link: GithubLink,
  acceptRelativePath: (path: string) => boolean,
  maxFiles: number,
  search: Search = fetch,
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
    const info = (await request(search, `${API}/repos/${enc(base)}`, 'json', token)) as {
      default_branch?: unknown
    }
    ref = typeof info.default_branch === 'string' ? info.default_branch : 'main'
  }
  let paths: string[]
  if (/\.(md|json)$/i.test(link.caminho)) paths = acceptRelativePath(link.caminho) ? [link.caminho] : []
  else {
    const tree = (await request(
      search,
      `${API}/repos/${enc(base)}/git/trees/${enc(ref)}?recursive=1`,
      'json',
      token,
    )) as {
      tree?: { path?: unknown; type?: unknown }[]
    }
    const inside = link.caminho ? `${link.caminho.replace(/\/$/, '')}/` : ''
    paths = (tree.tree ?? [])
      .filter((n) => n.type === 'blob' && typeof n.path === 'string')
      .map((n) => n.path as string)
      .filter((p) => !inside || p.startsWith(inside))
      .map((p) => p.slice(inside.length))
      .filter(acceptRelativePath)
      .map((p) => inside + p)
      .sort()
  }
  const source = `github.com/${base}${link.caminho ? `/${link.caminho}` : ''}`
  const files: { caminho: string; conteudo: string }[] = []
  const failures: { caminho: string; motivo: string }[] = []
  const inside =
    link.caminho && !/\.(md|json)$/i.test(link.caminho) ? `${link.caminho.replace(/\/$/, '')}/` : ''
  let quota = false
  for (const path of paths.slice(0, maxFiles)) {
    try {
      const content = (await request(
        search,
        `${RAW}/${enc(base)}/${enc(ref)}/${enc(path)}`,
        'texto',
        token,
        ATTACHMENT_LIMITS.bytes,
      )) as string
      files.push({ caminho: path.slice(inside.length), conteudo: content })
    } catch (error) {
      failures.push({ caminho: path, motivo: (error as Error).message })
      if (error instanceof GithubQuota) {
        if (!files.length) throw error
        quota = true
        break
      }
    }
  }
  return {
    fonte: source,
    arquivos: files,
    falhas: failures,
    cortadas: Math.max(0, paths.length - maxFiles),
    cota: quota,
  }
}

export async function findSkills(
  link: GithubLink,
  search: Search = fetch,
  token: string | null = null,
  only?: ChosenFiles,
): Promise<Findings> {
  const base = `${link.dono}/${link.repo}`
  let ref = link.ref
  if (!ref) {
    const info = (await request(search, `${API}/repos/${enc(base)}`, 'json', token)) as {
      default_branch?: unknown
    }
    ref = typeof info.default_branch === 'string' ? info.default_branch : 'main'
  }
  const sha = await commitOf(search, base, ref, token)
  const file = /\.md$/i.test(link.caminho)
  const { blobs, truncated } = await treeOf(search, base, sha, token).catch((error) => {
    if (file) return { blobs: [], truncated: false }
    throw error
  })
  const inside = link.caminho ? `${link.caminho.replace(/\/$/, '')}/` : ''
  const paths = file
    ? [link.caminho]
    : blobs
        .map((b) => b.caminho)
        .filter((p) => (!inside || p.startsWith(inside)) && /(^|\/)SKILL\.md$/i.test(p))
        .sort()
  const source = `github.com/${base}${link.caminho ? `/${link.caminho}` : ''}`
  const failures: Findings['falhas'] = truncated
    ? [
        {
          caminho: link.caminho || base,
          motivo: 'GitHub cut the file list short: some skills may be missing',
        },
      ]
    : []
  const listed = paths.slice(0, MAX_SKILLS_PER_LINK)
  const wanted = only ? listed.filter((p) => only.has(p)) : listed
  if (wanted.length === 0)
    return { repositorio: base, fonte: source, skills: [], falhas: failures, cortadas: 0, sha }
  const cut = only ? 0 : Math.max(0, paths.length - MAX_SKILLS_PER_LINK)
  const folders = blobs.filter((b) => /(^|\/)SKILL\.md$/i.test(b.caminho)).map((b) => folderOf(b.caminho))
  const skills: FoundSkill[] = []
  const rawText = (path: string, max?: number) =>
    request(search, `${RAW}/${enc(base)}/${sha}/${enc(path)}`, 'texto', token, max) as Promise<string>
  const allowed = attachmentsWithinLimits(listed, blobs, folders)
  for (const path of wanted) {
    try {
      const text = await rawText(path)
      const parsed = ofSkillMd(text)
      const folder = folderOf(path)
      const chosen = only?.get(path)
      const loaded: SkillAttachment[] = []
      for (const { blob, read } of allowed.get(path) ?? []) {
        if (chosen && !chosen.has(blob.slice(folder.length))) continue
        if (!read) {
          failures.push({ caminho: blob, motivo: 'left out: too large or past the link limit' })
          continue
        }
        try {
          loaded.push({
            caminho: blob.slice(folder.length),
            conteudo: await rawText(blob, ATTACHMENT_LIMITS.bytes),
          })
        } catch (error) {
          failures.push({ caminho: blob, motivo: (error as Error).message })
        }
      }
      const { aceitos, fora } = filterAttachments(loaded)
      for (const f of fora) failures.push({ caminho: folder + f.caminho, motivo: f.motivo })
      skills.push({ ...parsed, caminho: path, texto: text, anexos: aceitos })
    } catch (error) {
      failures.push({ caminho: path, motivo: (error as Error).message })
    }
  }
  return { repositorio: base, fonte: source, skills, falhas: failures, cortadas: cut, sha }
}

const folderOf = (path: string) => path.slice(0, path.lastIndexOf('/') + 1)

function attachmentsWithinLimits(
  listed: string[],
  blobs: { caminho: string; tamanho: number }[],
  folders: string[],
) {
  const allowed = new Map<string, { blob: string; read: boolean }[]>()
  let readings = 0
  for (const path of listed) {
    const folder = folderOf(path)
    const nested = folders.filter((o) => o !== folder && o.startsWith(folder))
    const own = blobs.filter(
      (b) =>
        b.caminho.startsWith(folder) &&
        b.caminho !== path &&
        acceptedAttachment(b.caminho.slice(folder.length)) &&
        !nested.some((o) => b.caminho.startsWith(o)),
    )
    allowed.set(
      path,
      own.map((b) => {
        const read = b.tamanho <= ATTACHMENT_LIMITS.bytes && readings < MAX_ATTACHMENTS_PER_LINK
        if (read) readings++
        return { blob: b.caminho, read }
      }),
    )
  }
  return allowed
}

async function commitOf(search: Search, base: string, ref: string, token: string | null) {
  const commit = (await request(search, `${API}/repos/${enc(base)}/commits/${enc(ref)}`, 'json', token)) as {
    sha?: unknown
  }
  if (typeof commit.sha !== 'string' || !/^[0-9a-f]{40}$/.test(commit.sha))
    throw new Error('GitHub did not say which commit this is')
  return commit.sha
}

async function treeOf(search: Search, base: string, ref: string, token: string | null) {
  const tree = (await request(
    search,
    `${API}/repos/${enc(base)}/git/trees/${enc(ref)}?recursive=1`,
    'json',
    token,
  )) as { tree?: { path?: unknown; type?: unknown; size?: unknown }[]; truncated?: unknown }
  const blobs = (tree.tree ?? [])
    .filter((n) => n.type === 'blob' && typeof n.path === 'string')
    .map((n) => ({ caminho: n.path as string, tamanho: typeof n.size === 'number' ? n.size : 0 }))
  return { blobs, truncated: tree.truncated === true }
}

export async function withTokenIfNeeded<T>(
  read: (token: string | null) => Promise<T>,
  token: () => Promise<string | null>,
): Promise<T & { comAppDoGithub: boolean }> {
  try {
    return { ...(await read(null)), comAppDoGithub: false }
  } catch (error) {
    if (!(error instanceof GithubNotFound || error instanceof GithubQuota)) throw error
    const t = await token().catch(() => null)
    if (!t) throw error
    return { ...(await read(t)), comAppDoGithub: true }
  }
}
