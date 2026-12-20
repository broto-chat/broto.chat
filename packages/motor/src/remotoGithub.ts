import { type CommitDoLaco, ehReversao } from '@broto/tipos'
import { type ContratoProjeto, validaContrato } from '@broto/tipos/contrato'
import { buscaSegura, type OpcoesRede } from './destinoSeguro'
import { patchId } from './patchId'

const API = 'https://api.github.com'
const TRINTA_DIAS_MS = 30 * 86_400_000
const MAX_PAGINAS = 30

export interface PrNoRemoto {
  numero: number
  sha: string
  base: string
  arquivos: string[]
  patchId: string | null
  ramo: string
  titulo: string
  descricao: string
}

export interface LeituraRemota {
  principal: string
  contrato: ContratoProjeto | null
  historico: { entregas: number; reversoes: number }
  pr: PrNoRemoto
}

export type ResultadoRemoto = ({ ok: true } & LeituraRemota) | { ok: false; motivo: string }

export interface PedidoRemoto {
  repositorio: string
  token: string
  numero?: number | null
  ramo?: string
  rede?: Omit<OpcoesRede, 'confere'>
}

export async function lerRemoto(p: PedidoRemoto): Promise<ResultadoRemoto> {
  const repo = p.repositorio
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return { ok: false, motivo: `repositório inválido (${repo})` }
  const cabecalhos = {
    authorization: `Bearer ${p.token}`,
    accept: 'application/vnd.github+json',
    'user-agent': 'broto',
    'x-github-api-version': '2022-11-28',
  }
  const pega = (caminho: string, accept?: string) =>
    buscaSegura(
      `${API}${caminho}`,
      { headers: accept ? { ...cabecalhos, accept } : cabecalhos },
      p.rede ?? {},
    )
  const json = async <T>(caminho: string): Promise<T> => {
    const r = await pega(caminho)
    if (!r.ok) throw new Error(`o GitHub respondeu ${r.status} em ${caminho.split('?')[0]}`)
    return (await r.json()) as T
  }
  try {
    const { default_branch: principal } = await json<{ default_branch: string }>(`/repos/${repo}`)
    if (!principal) return { ok: false, motivo: 'o GitHub não disse qual é o ramo principal' }

    let numero = p.numero ?? null
    if (numero === null) {
      const dono = repo.split('/')[0]
      const abertos = await json<{ number: number }[]>(
        `/repos/${repo}/pulls?state=open&per_page=2&head=${encodeURIComponent(`${dono}:${p.ramo ?? ''}`)}`,
      )
      if (!p.ramo || abertos.length !== 1)
        return { ok: false, motivo: 'não achei um PR aberto só para este ramo: diga o número do PR' }
      numero = (abertos[0] as { number: number }).number
    }
    const pr = await json<{
      head: { sha: string; ref?: string }
      base: { ref: string }
      title?: string
      body?: string | null
    }>(`/repos/${repo}/pulls/${numero}`)
    const diff = await pega(`/repos/${repo}/pulls/${numero}`, 'application/vnd.github.diff')
    const idDoPatch = diff.ok ? patchId(Buffer.from(await diff.arrayBuffer())) : null

    const arquivos: string[] = []
    for (let pagina = 1; pagina <= MAX_PAGINAS; pagina++) {
      const lote = await json<{ filename: string; previous_filename?: string }[]>(
        `/repos/${repo}/pulls/${numero}/files?per_page=100&page=${pagina}`,
      )
      for (const f of lote) arquivos.push(f.filename, ...(f.previous_filename ? [f.previous_filename] : []))
      if (lote.length < 100) break
      if (pagina === MAX_PAGINAS)
        return { ok: false, motivo: 'o PR tem arquivos demais para conferir (mais de 3000)' }
    }

    let contrato: ContratoProjeto | null = null
    const lido = await pega(
      `/repos/${repo}/contents/broto.json?ref=${encodeURIComponent(principal)}`,
      'application/vnd.github.raw+json',
    )
    if (lido.status === 200) {
      let bruto: unknown
      try {
        bruto = JSON.parse(await lido.text())
      } catch {
        return { ok: false, motivo: `o broto.json de ${principal} não é JSON` }
      }
      const v = validaContrato(bruto)
      if (!v.ok) return { ok: false, motivo: `o broto.json de ${principal} é inválido` }
      contrato = v.contrato
    } else if (lido.status !== 404) {
      return { ok: false, motivo: `o GitHub respondeu ${lido.status} ao ler o broto.json` }
    }

    const desde = new Date(Date.now() - TRINTA_DIAS_MS).toISOString()
    const commits = await json<{ parents?: unknown[]; commit: { message: string } }[]>(
      `/repos/${repo}/commits?sha=${encodeURIComponent(principal)}&since=${encodeURIComponent(desde)}&per_page=100`,
    )
    const titulos = commits
      .filter((c) => (c.parents?.length ?? 1) < 2)
      .map((c) => c.commit.message.split('\n')[0] ?? '')
    return {
      ok: true,
      principal,
      contrato,
      historico: {
        entregas: titulos.length,
        reversoes: titulos.filter(ehReversao).length,
      },
      pr: {
        numero,
        sha: pr.head.sha,
        base: pr.base.ref,
        arquivos,
        patchId: idDoPatch,
        ramo: pr.head.ref ?? '',
        titulo: pr.title ?? '',
        descricao: pr.body ?? '',
      },
    }
  } catch (e) {
    return { ok: false, motivo: `não consegui ler o GitHub (${e instanceof Error ? e.message : 'erro'})` }
  }
}

const SEMANAS_LIDAS_MS = 56 * 86_400_000
const MAX_PAGINAS_COMMITS = 5

export type LeituraLaco =
  | { ok: true; principal: string; contrato: ContratoProjeto | null; commits: CommitDoLaco[] }
  | { ok: false; motivo: string }

export async function lerLaco(p: {
  repositorio: string
  token: string
  agora?: number
  rede?: Omit<OpcoesRede, 'confere'>
}): Promise<LeituraLaco> {
  const repo = p.repositorio
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return { ok: false, motivo: `repositório inválido (${repo})` }
  const cabecalhos = {
    authorization: `Bearer ${p.token}`,
    accept: 'application/vnd.github+json',
    'user-agent': 'broto',
    'x-github-api-version': '2022-11-28',
  }
  const pega = (caminho: string, accept?: string) =>
    buscaSegura(
      `${API}${caminho}`,
      { headers: accept ? { ...cabecalhos, accept } : cabecalhos },
      p.rede ?? {},
    )
  try {
    const r = await pega(`/repos/${repo}`)
    if (r.status === 404) return { ok: false, motivo: 'o GitHub do time não enxerga este repositório' }
    if (!r.ok) return { ok: false, motivo: `o GitHub respondeu ${r.status}` }
    const { default_branch: principal } = (await r.json()) as { default_branch?: string }
    if (!principal) return { ok: false, motivo: 'o GitHub não disse qual é o ramo principal' }

    let contrato: ContratoProjeto | null = null
    const lido = await pega(
      `/repos/${repo}/contents/broto.json?ref=${encodeURIComponent(principal)}`,
      'application/vnd.github.raw+json',
    )
    if (lido.status === 200) {
      try {
        const v = validaContrato(JSON.parse(await lido.text()))
        if (v.ok) contrato = v.contrato
      } catch {
        contrato = null
      }
    }

    const desde = new Date((p.agora ?? Date.now()) - SEMANAS_LIDAS_MS).toISOString()
    const commits: CommitDoLaco[] = []
    for (let pagina = 1; pagina <= MAX_PAGINAS_COMMITS; pagina++) {
      const c = await pega(
        `/repos/${repo}/commits?sha=${encodeURIComponent(principal)}&since=${encodeURIComponent(desde)}&per_page=100&page=${pagina}`,
      )
      if (!c.ok) return { ok: false, motivo: `o GitHub respondeu ${c.status} ao ler os commits` }
      const lote = (await c.json()) as {
        parents?: unknown[]
        commit: { message: string; committer?: { date?: string } }
      }[]
      for (const x of lote) {
        if ((x.parents?.length ?? 1) >= 2) continue
        const em = Date.parse(x.commit.committer?.date ?? '')
        if (Number.isFinite(em)) commits.push({ em, titulo: x.commit.message.split('\n')[0] ?? '' })
      }
      if (lote.length < 100) break
    }
    return { ok: true, principal, contrato, commits }
  } catch (e) {
    return { ok: false, motivo: `não consegui ler o GitHub (${e instanceof Error ? e.message : 'erro'})` }
  }
}
