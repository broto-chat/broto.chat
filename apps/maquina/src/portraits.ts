import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { spawnSync } from 'bun'
import { t } from './i18n'

export type PortraitLimits = {
  retratosPorAgente: number
  maxBytesPorArquivo: number
  maxBytesDaPasta: number
}

export const DEFAULT_LIMITS: PortraitLimits = {
  retratosPorAgente: 20,
  maxBytesPorArquivo: 20 * 1024 * 1024,
  maxBytesDaPasta: 500 * 1024 * 1024,
}

const OUTSIDE = new Set(['.navegador', 'node_modules', '.tmp', '.cache', '.npm'])

export type Portrait = { id: string; criado: number }
export type PortraitResult = { ok: true; id: string; foraGrandes: string[] } | { ok: false; motivo: string }
export type Changes = { criados: string[]; alterados: string[]; apagados: string[] }
export type RollbackResult =
  | { ok: true; antes: string | null; restaurados: string[]; removidos: string[]; recusados: string[] }
  | { ok: false; erro: string }

const ID = /^[0-9]{13}-[0-9a-f]{6}$/

export class Portraits {
  constructor(
    private raiz: string,
    private limites: PortraitLimits = DEFAULT_LIMITS,
  ) {}

  private repo(agent: string) {
    return join(this.raiz, 'retratos', `${agent.replace(/[^a-zA-Z0-9_-]/g, '')}.git`)
  }

  private git(agent: string, folder: string, args: string[], input?: string) {
    const repo = this.repo(agent)
    const r = spawnSync(
      [
        'git',
        '-c',
        'core.autocrlf=false',
        '-c',
        'gc.auto=0',
        '-c',
        'core.quotepath=off',
        '-c',
        'core.compression=0',
        '-c',
        'core.looseCompression=0',
        '-c',
        'core.fsync=none',
        ...args,
      ],
      {
        cwd: folder,
        stdin: input === undefined ? undefined : Buffer.from(input),
        env: {
          PATH: process.env.PATH ?? '',
          HOME: this.raiz,
          GIT_DIR: repo,
          GIT_WORK_TREE: folder,
          GIT_INDEX_FILE: join(repo, 'indice'),
          GIT_AUTHOR_NAME: 'retrato',
          GIT_AUTHOR_EMAIL: 'retrato@local',
          GIT_COMMITTER_NAME: 'retrato',
          GIT_COMMITTER_EMAIL: 'retrato@local',
          GIT_CONFIG_NOSYSTEM: '1',
          GIT_CONFIG_GLOBAL: '/dev/null',
        },
      },
    )
    return { ok: r.exitCode === 0, out: r.stdout.toString(), err: r.stderr.toString() }
  }

  private prepare(agent: string) {
    const repo = this.repo(agent)
    mkdirSync(dirname(repo), { recursive: true, mode: 0o700 })
    chmodSync(dirname(repo), 0o700)
    if (!existsSync(join(repo, 'HEAD'))) {
      const r = spawnSync(['git', 'init', '--bare', '-q', repo], { env: { PATH: process.env.PATH ?? '' } })
      if (r.exitCode !== 0) return false
    }
    chmodSync(repo, 0o700)
    return true
  }

  private varre(folder: string) {
    let total = 0
    const large: string[] = []
    const repos: string[] = []
    const anda = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        if (OUTSIDE.has(e.name) && dir === folder) continue
        if (e.name === 'node_modules' || e.name === '.git') continue
        const p = join(dir, e.name)
        if (e.isDirectory()) {
          if (existsSync(join(p, '.git'))) repos.push(relative(folder, p).split(sep).join('/'))
          else anda(p)
        } else if (e.isFile()) {
          const t = lstatSync(p).size
          if (t > this.limites.maxBytesPorArquivo) large.push(relative(folder, p).split(sep).join('/'))
          else total += t
        }
      }
    }
    anda(folder)
    return { total, grandes: large, repos }
  }

  private outsideRules(agent: string, large: string[]) {
    const esc = (s: string) => `/${s.replace(/([\\*?[\]!#])/g, '\\$1')}`
    const lines = [...[...OUTSIDE].map((name) => `${name}/`), ...large.map(esc)]
    mkdirSync(join(this.repo(agent), 'info'), { recursive: true })
    writeFileSync(join(this.repo(agent), 'info', 'exclude'), `${lines.join('\n')}\n`)
  }

  private recordCurrentTree(agent: string, folder: string, large: string[]) {
    this.outsideRules(agent, large)
    const a = this.git(agent, folder, ['add', '-A', '.'])
    if (!a.ok) return null
    const w = this.git(agent, folder, ['write-tree'])
    return w.ok ? w.out.trim() : null
  }

  take(agent: string, folder: string): PortraitResult {
    try {
      if (!this.prepare(agent)) return { ok: false, motivo: t('snapshot.git') }
      const { total, grandes, repos } = this.varre(folder)
      if (total > this.limites.maxBytesDaPasta) {
        return { ok: false, motivo: t('snapshot.tooBig', { mb: Math.round(total / 1048576) }) }
      }
      const arv = this.recordCurrentTree(agent, folder, [...grandes, ...repos])
      if (!arv) return { ok: false, motivo: t('snapshot.readFailed') }
      const c = this.git(agent, folder, ['commit-tree', arv, '-m', 'retrato'])
      if (!c.ok) return { ok: false, motivo: t('snapshot.saveFailed') }
      const id = `${Date.now()}-${Math.random().toString(16).slice(2, 8).padEnd(6, '0')}`
      if (!this.git(agent, folder, ['update-ref', `refs/retratos/${id}`, c.out.trim()]).ok) {
        return { ok: false, motivo: t('snapshot.saveFailed') }
      }
      this.prune(agent, folder)
      return { ok: true, id, foraGrandes: grandes }
    } catch (e) {
      return { ok: false, motivo: e instanceof Error ? e.message : t('snapshot.error') }
    }
  }

  list(agent: string, folder: string): Portrait[] {
    if (!existsSync(join(this.repo(agent), 'HEAD'))) return []
    const r = this.git(agent, folder, ['for-each-ref', '--format=%(refname:short)', 'refs/retratos'])
    return r.out
      .split('\n')
      .map((l) => l.trim().replace(/^retratos\//, ''))
      .filter((id) => ID.test(id))
      .sort()
      .reverse()
      .map((id) => ({ id, criado: Number(id.slice(0, 13)) }))
  }

  private prune(agent: string, folder: string) {
    const old = this.list(agent, folder).slice(this.limites.retratosPorAgente)
    if (old.length === 0) return
    for (const v of old) this.git(agent, folder, ['update-ref', '-d', `refs/retratos/${v.id}`])
    this.git(agent, folder, ['gc', '--prune=now', '-q'])
  }

  private diff(agent: string, folder: string, id: string) {
    if (!ID.test(id) || !this.list(agent, folder).some((r) => r.id === id)) return null
    const { grandes, repos } = this.varre(folder)
    const current = this.recordCurrentTree(agent, folder, [...grandes, ...repos])
    if (!current) return null
    const d = this.git(agent, folder, [
      'diff-tree',
      '-r',
      '--no-renames',
      '-z',
      '--raw',
      `refs/retratos/${id}`,
      current,
    ])
    if (!d.ok) return null
    const parts = d.out.split('\0').filter(Boolean)
    const items: { s: string; caminho: string }[] = []
    for (let i = 0; i + 1 < parts.length; i += 2) {
      items.push({ s: (parts[i] ?? '').trim().split(/\s+/).pop()?.[0] ?? '', caminho: parts[i + 1] ?? '' })
    }
    return items
  }

  changes(agent: string, folder: string, id: string): Changes | null {
    const items = this.diff(agent, folder, id)
    if (!items) return null
    const m: Changes = { criados: [], alterados: [], apagados: [] }
    for (const i of items) {
      if (i.s === 'A') m.criados.push(i.caminho)
      else if (i.s === 'D') m.apagados.push(i.caminho)
      else m.alterados.push(i.caminho)
    }
    return m
  }

  rollback(agent: string, folder: string, id: string, inRun: boolean): RollbackResult {
    if (inRun) return { ok: false, erro: t('snapshot.running') }
    const items = this.diff(agent, folder, id)
    if (!items) return { ok: false, erro: t('snapshot.missing') }
    const before = this.take(agent, folder)
    const base = realpathSync(folder)
    const restaurados: string[] = []
    const removidos: string[] = []
    const rejected: string[] = []
    for (const i of items) {
      const target = this.safeTarget(base, i.caminho)
      if (!target) {
        rejected.push(i.caminho)
        continue
      }
      if (i.s === 'A') {
        rmSync(target, { force: true, recursive: true })
        removidos.push(i.caminho)
        continue
      }
      const mode = this.git(agent, folder, ['ls-tree', `refs/retratos/${id}`, '--', i.caminho]).out.split(
        ' ',
      )[0]
      if (mode === '120000' || mode === '160000') {
        rejected.push(i.caminho)
        continue
      }
      const blob = spawnSync(['git', 'cat-file', 'blob', `refs/retratos/${id}:${i.caminho}`], {
        env: { GIT_DIR: this.repo(agent), PATH: process.env.PATH ?? '' },
      })
      if (blob.exitCode !== 0) {
        rejected.push(i.caminho)
        continue
      }
      try {
        mkdirSync(dirname(target), { recursive: true })
        let current: ReturnType<typeof lstatSync> | null = null
        try {
          current = lstatSync(target)
        } catch {}
        if (current?.isDirectory()) rmSync(target, { recursive: true, force: true })
        else if (current) rmSync(target, { force: true })
        writeFileSync(target, blob.stdout, { mode: mode === '100755' ? 0o755 : 0o644, flag: 'wx' })
      } catch {
        rejected.push(i.caminho)
        continue
      }
      restaurados.push(i.caminho)
    }
    return { ok: true, antes: before.ok ? before.id : null, restaurados, removidos, recusados: rejected }
  }

  private safeTarget(base: string, path: string): string | null {
    if (!path || path.startsWith('/') || path.split('/').includes('..')) return null
    const target = resolve(base, path)
    if (target !== base && !target.startsWith(base + sep)) return null
    let current = base
    for (const part of relative(base, dirname(target)).split(sep).filter(Boolean)) {
      current = join(current, part)
      if (!existsSync(current)) break
      if (lstatSync(current).isSymbolicLink() || !lstatSync(current).isDirectory()) return null
    }
    return target
  }

  remove(agent: string) {
    rmSync(this.repo(agent), { recursive: true, force: true })
  }
}
