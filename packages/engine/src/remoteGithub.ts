import { isRevert, type LoopCommit } from '@broto/types'
import { type ProjectContract, validateContract } from '@broto/types/contract'
import { patchId } from './patchId'
import { type NetworkOptions, safeSearch } from './safeDestination'

const API = 'https://api.github.com'
const THIRTY_DAYS_MS = 30 * 86_400_000
const MAX_PAGES = 30

export interface RemotePr {
  numero: number
  sha: string
  base: string
  arquivos: string[]
  patchId: string | null
  ramo: string
  titulo: string
  descricao: string
}

export interface RemoteReading {
  principal: string
  contrato: ProjectContract | null
  historico: { entregas: number; reversoes: number }
  pr: RemotePr
}

export type RemoteResult = ({ ok: true } & RemoteReading) | { ok: false; motivo: string }

export interface RemoteRequest {
  repositorio: string
  token: string
  numero?: number | null
  ramo?: string
  rede?: Omit<NetworkOptions, 'confere'>
}

export async function readRemote(p: RemoteRequest): Promise<RemoteResult> {
  const repo = p.repositorio
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return { ok: false, motivo: `invalid repository (${repo})` }
  const headers = {
    authorization: `Bearer ${p.token}`,
    accept: 'application/vnd.github+json',
    'user-agent': 'broto',
    'x-github-api-version': '2022-11-28',
  }
  const get = (path: string, accept?: string) =>
    safeSearch(`${API}${path}`, { headers: accept ? { ...headers, accept } : headers }, p.rede ?? {})
  const json = async <T>(path: string): Promise<T> => {
    const r = await get(path)
    if (!r.ok) throw new Error(`o GitHub respondeu ${r.status} em ${path.split('?')[0]}`)
    return (await r.json()) as T
  }
  try {
    const { default_branch: main } = await json<{ default_branch: string }>(`/repos/${repo}`)
    if (!main) return { ok: false, motivo: 'GitHub did not say which is the main branch' }

    let number = p.numero ?? null
    if (number === null) {
      const owner = repo.split('/')[0]
      const open = await json<{ number: number }[]>(
        `/repos/${repo}/pulls?state=open&per_page=2&head=${encodeURIComponent(`${owner}:${p.ramo ?? ''}`)}`,
      )
      if (!p.ramo || open.length !== 1)
        return { ok: false, motivo: 'no open PR found for this branch alone: give the PR number' }
      number = (open[0] as { number: number }).number
    }
    const pr = await json<{
      head: { sha: string; ref?: string }
      base: { ref: string }
      title?: string
      body?: string | null
    }>(`/repos/${repo}/pulls/${number}`)
    const diff = await get(`/repos/${repo}/pulls/${number}`, 'application/vnd.github.diff')
    const patchIdOf = diff.ok ? patchId(Buffer.from(await diff.arrayBuffer())) : null

    const files: string[] = []
    for (let page = 1; page <= MAX_PAGES; page++) {
      const batch = await json<{ filename: string; previous_filename?: string }[]>(
        `/repos/${repo}/pulls/${number}/files?per_page=100&page=${page}`,
      )
      for (const f of batch) files.push(f.filename, ...(f.previous_filename ? [f.previous_filename] : []))
      if (batch.length < 100) break
      if (page === MAX_PAGES)
        return { ok: false, motivo: 'the PR has too many files to check (more than 3000)' }
    }

    let contract: ProjectContract | null = null
    const read = await get(
      `/repos/${repo}/contents/broto.json?ref=${encodeURIComponent(main)}`,
      'application/vnd.github.raw+json',
    )
    if (read.status === 200) {
      let raw: unknown
      try {
        raw = JSON.parse(await read.text())
      } catch {
        return { ok: false, motivo: `the broto.json of ${main} is not JSON` }
      }
      const v = validateContract(raw)
      if (!v.ok) return { ok: false, motivo: `the broto.json of ${main} is invalid` }
      contract = v.contrato
    } else if (read.status !== 404) {
      return { ok: false, motivo: `o GitHub respondeu ${read.status} ao ler o broto.json` }
    }

    const since = new Date(Date.now() - THIRTY_DAYS_MS).toISOString()
    const commits = await json<{ parents?: unknown[]; commit: { message: string } }[]>(
      `/repos/${repo}/commits?sha=${encodeURIComponent(main)}&since=${encodeURIComponent(since)}&per_page=100`,
    )
    const titles = commits
      .filter((c) => (c.parents?.length ?? 1) < 2)
      .map((c) => c.commit.message.split('\n')[0] ?? '')
    return {
      ok: true,
      principal: main,
      contrato: contract,
      historico: {
        entregas: titles.length,
        reversoes: titles.filter(isRevert).length,
      },
      pr: {
        numero: number,
        sha: pr.head.sha,
        base: pr.base.ref,
        arquivos: files,
        patchId: patchIdOf,
        ramo: pr.head.ref ?? '',
        titulo: pr.title ?? '',
        descricao: pr.body ?? '',
      },
    }
  } catch (e) {
    return { ok: false, motivo: `could not read GitHub (${e instanceof Error ? e.message : 'error'})` }
  }
}

const READ_WEEKS_MS = 56 * 86_400_000
const MAX_COMMITS_PAGES = 5

export type LoopReading =
  | { ok: true; principal: string; contrato: ProjectContract | null; commits: LoopCommit[] }
  | { ok: false; motivo: string }

export async function readLoop(p: {
  repositorio: string
  token: string
  agora?: number
  rede?: Omit<NetworkOptions, 'confere'>
}): Promise<LoopReading> {
  const repo = p.repositorio
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return { ok: false, motivo: `invalid repository (${repo})` }
  const headers = {
    authorization: `Bearer ${p.token}`,
    accept: 'application/vnd.github+json',
    'user-agent': 'broto',
    'x-github-api-version': '2022-11-28',
  }
  const get = (path: string, accept?: string) =>
    safeSearch(`${API}${path}`, { headers: accept ? { ...headers, accept } : headers }, p.rede ?? {})
  try {
    const r = await get(`/repos/${repo}`)
    if (r.status === 404) return { ok: false, motivo: 'the team GitHub cannot see this repository' }
    if (!r.ok) return { ok: false, motivo: `o GitHub respondeu ${r.status}` }
    const { default_branch: main } = (await r.json()) as { default_branch?: string }
    if (!main) return { ok: false, motivo: 'GitHub did not say which is the main branch' }

    let contract: ProjectContract | null = null
    const read = await get(
      `/repos/${repo}/contents/broto.json?ref=${encodeURIComponent(main)}`,
      'application/vnd.github.raw+json',
    )
    if (read.status === 200) {
      try {
        const v = validateContract(JSON.parse(await read.text()))
        if (v.ok) contract = v.contrato
      } catch {
        contract = null
      }
    }

    const since = new Date((p.agora ?? Date.now()) - READ_WEEKS_MS).toISOString()
    const commits: LoopCommit[] = []
    for (let page = 1; page <= MAX_COMMITS_PAGES; page++) {
      const c = await get(
        `/repos/${repo}/commits?sha=${encodeURIComponent(main)}&since=${encodeURIComponent(since)}&per_page=100&page=${page}`,
      )
      if (!c.ok) return { ok: false, motivo: `o GitHub respondeu ${c.status} ao ler os commits` }
      const batch = (await c.json()) as {
        parents?: unknown[]
        commit: { message: string; committer?: { date?: string } }
      }[]
      for (const x of batch) {
        if ((x.parents?.length ?? 1) >= 2) continue
        const inIn = Date.parse(x.commit.committer?.date ?? '')
        if (Number.isFinite(inIn)) commits.push({ em: inIn, titulo: x.commit.message.split('\n')[0] ?? '' })
      }
      if (batch.length < 100) break
    }
    return { ok: true, principal: main, contrato: contract, commits }
  } catch (e) {
    return { ok: false, motivo: `could not read GitHub (${e instanceof Error ? e.message : 'error'})` }
  }
}
