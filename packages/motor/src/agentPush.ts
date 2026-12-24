import { quotes } from '@broto/tipos/contract'
import { noteAuthor } from './prAuthorship'
import { commandFolder, remoteRepository } from './projectContract'
import { type Context, runInAgent } from './tools/common'

export interface SeenPush {
  pasta: string
  remoto: string
  ramos: string[]
  usaAtual: boolean
}

const PUSH = /(?:^|[\s;&|(])git((?:\s+-[Cc]\s+\S+|\s+-{1,2}[\w-]+(?:=\S+)?)*)\s+push\b([^;&|\n)]*)/g

const withoutQuotes = (t: string) => t.replace(/^["']|["']$/g, '')

const OPTIONS_WITH_VALUE = new Set(['--repo', '--receive-pack', '--exec', '--push-option', '-o', '--signed'])

function refspecBranch(refspec: string): string | null {
  const clean = refspec.replace(/^\+/, '')
  const destination = clean.includes(':') ? clean.slice(clean.indexOf(':') + 1) : clean
  const branch = destination.replace(/^refs\/heads\//, '')
  if (!branch || branch.startsWith('refs/')) return null
  return branch
}

export function commandPushes(command: string): SeenPush[] {
  const seen: SeenPush[] = []
  for (const m of command.matchAll(PUSH)) {
    const before = m[1] ?? ''
    const dirC = /-C\s+(\S+)/.exec(before)?.[1]
    const base = commandFolder(command)
    const folder = dirC ? (base === '.' ? withoutQuotes(dirC) : `${base}/${withoutQuotes(dirC)}`) : base
    const tokens = (m[2] ?? '').trim().split(/\s+/).filter(Boolean).map(withoutQuotes)
    const positional: string[] = []
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i] as string
      if (t.startsWith('-')) {
        if (OPTIONS_WITH_VALUE.has(t)) i++
        continue
      }
      positional.push(t)
    }
    const [remote = '', ...refspecs] = positional
    const branches: string[] = []
    let useCurrent = refspecs.length === 0
    for (const r of refspecs) {
      const branch = refspecBranch(r)
      if (branch === 'HEAD' || r === 'HEAD' || r.startsWith('HEAD:')) useCurrent = true
      if (branch && branch !== 'HEAD') branches.push(branch)
    }
    seen.push({ pasta: folder, remoto: remote, ramos: branches, usaAtual: useCurrent })
  }
  return seen
}

export async function notePushes(ctx: Context, command: string) {
  for (const p of commandPushes(command)) {
    const remote = p.remoto || 'origin'
    const r = await runInAgent(
      ctx,
      `cd ${quotes(p.pasta)} && git rev-parse --abbrev-ref HEAD && (git rev-parse --abbrev-ref --symbolic-full-name @{u} 2>/dev/null || echo) && (git remote get-url ${quotes(remote)} 2>/dev/null || echo ${quotes(remote)})`,
    ).catch(() => null)
    if (r?.codigo !== 0) continue
    const [current = '', upstream = '', url = ''] = r.saida.split('\n').map((l) => l.trim())
    const repository = remoteRepository(url)
    if (!repository) continue
    const branches = new Set(p.ramos)
    if (p.usaAtual && current && current !== 'HEAD') branches.add(current)
    if (p.usaAtual && upstream.includes('/')) branches.add(upstream.slice(upstream.indexOf('/') + 1))
    for (const branch of branches)
      noteAuthor(ctx.db, 'pushed', {
        workspaceId: ctx.agente.workspaceId,
        repositorio: repository,
        agenteId: ctx.agente.id,
        ramo: branch,
      })
  }
}
