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

export type LimitesRetrato = {
  retratosPorAgente: number
  maxBytesPorArquivo: number
  maxBytesDaPasta: number
}

export const LIMITES_PADRAO: LimitesRetrato = {
  retratosPorAgente: 20,
  maxBytesPorArquivo: 20 * 1024 * 1024,
  maxBytesDaPasta: 500 * 1024 * 1024,
}

const FORA = new Set(['.navegador', 'node_modules'])

export type Retrato = { id: string; criado: number }
export type ResultadoRetrato = { ok: true; id: string; foraGrandes: string[] } | { ok: false; motivo: string }
export type Mudancas = { criados: string[]; alterados: string[]; apagados: string[] }
export type ResultadoVolta =
  | { ok: true; antes: string | null; restaurados: string[]; removidos: string[]; recusados: string[] }
  | { ok: false; erro: string }

const ID = /^[0-9]{13}-[0-9a-f]{6}$/

export class Retratos {
  constructor(
    private raiz: string,
    private limites: LimitesRetrato = LIMITES_PADRAO,
  ) {}

  private repo(agente: string) {
    return join(this.raiz, 'retratos', `${agente.replace(/[^a-zA-Z0-9_-]/g, '')}.git`)
  }

  private git(agente: string, pasta: string, args: string[], input?: string) {
    const repo = this.repo(agente)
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
        cwd: pasta,
        stdin: input === undefined ? undefined : Buffer.from(input),
        env: {
          PATH: process.env.PATH ?? '',
          HOME: this.raiz,
          GIT_DIR: repo,
          GIT_WORK_TREE: pasta,
          GIT_INDEX_FILE: join(repo, 'indice'),
          GIT_AUTHOR_NAME: 'retrato',
          GIT_AUTHOR_EMAIL: 'retrato@local',
          GIT_COMMITTER_NAME: 'retrato',
          GIT_COMMITTER_EMAIL: 'retrato@local',
          GIT_CONFIG_NOSYSTEM: '1',
        },
      },
    )
    return { ok: r.exitCode === 0, out: r.stdout.toString(), err: r.stderr.toString() }
  }

  private prepara(agente: string) {
    const repo = this.repo(agente)
    mkdirSync(dirname(repo), { recursive: true, mode: 0o700 })
    chmodSync(dirname(repo), 0o700)
    if (!existsSync(join(repo, 'HEAD'))) {
      const r = spawnSync(['git', 'init', '--bare', '-q', repo], { env: { PATH: process.env.PATH ?? '' } })
      if (r.exitCode !== 0) return false
    }
    chmodSync(repo, 0o700)
    return true
  }

  private varre(pasta: string) {
    let total = 0
    const grandes: string[] = []
    const repos: string[] = []
    const anda = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        if (FORA.has(e.name) && dir === pasta) continue
        if (e.name === 'node_modules' || e.name === '.git') continue
        const p = join(dir, e.name)
        if (e.isDirectory()) {
          if (existsSync(join(p, '.git'))) repos.push(relative(pasta, p).split(sep).join('/'))
          else anda(p)
        } else if (e.isFile()) {
          const t = lstatSync(p).size
          if (t > this.limites.maxBytesPorArquivo) grandes.push(relative(pasta, p).split(sep).join('/'))
          else total += t
        }
      }
    }
    anda(pasta)
    return { total, grandes, repos }
  }

  private regrasDeFora(agente: string, grandes: string[]) {
    const esc = (s: string) => `/${s.replace(/([\\*?[\]!#])/g, '\\$1')}`
    const linhas = ['.navegador/', 'node_modules/', ...grandes.map(esc)]
    mkdirSync(join(this.repo(agente), 'info'), { recursive: true })
    writeFileSync(join(this.repo(agente), 'info', 'exclude'), `${linhas.join('\n')}\n`)
  }

  private gravaArvoreAtual(agente: string, pasta: string, grandes: string[]) {
    this.regrasDeFora(agente, grandes)
    const a = this.git(agente, pasta, ['add', '-A', '.'])
    if (!a.ok) return null
    const w = this.git(agente, pasta, ['write-tree'])
    return w.ok ? w.out.trim() : null
  }

  tirar(agente: string, pasta: string): ResultadoRetrato {
    try {
      if (!this.prepara(agente)) return { ok: false, motivo: 'git indisponível' }
      const { total, grandes, repos } = this.varre(pasta)
      if (total > this.limites.maxBytesDaPasta) {
        return { ok: false, motivo: `pasta maior que o teto (${Math.round(total / 1048576)} MB)` }
      }
      const arv = this.gravaArvoreAtual(agente, pasta, [...grandes, ...repos])
      if (!arv) return { ok: false, motivo: 'não deu para ler a pasta' }
      const c = this.git(agente, pasta, ['commit-tree', arv, '-m', 'retrato'])
      if (!c.ok) return { ok: false, motivo: 'não deu para gravar o retrato' }
      const id = `${Date.now()}-${Math.random().toString(16).slice(2, 8).padEnd(6, '0')}`
      if (!this.git(agente, pasta, ['update-ref', `refs/retratos/${id}`, c.out.trim()]).ok) {
        return { ok: false, motivo: 'não deu para gravar o retrato' }
      }
      this.poda(agente, pasta)
      return { ok: true, id, foraGrandes: grandes }
    } catch (e) {
      return { ok: false, motivo: e instanceof Error ? e.message : 'erro ao tirar o retrato' }
    }
  }

  lista(agente: string, pasta: string): Retrato[] {
    if (!existsSync(join(this.repo(agente), 'HEAD'))) return []
    const r = this.git(agente, pasta, ['for-each-ref', '--format=%(refname:short)', 'refs/retratos'])
    return r.out
      .split('\n')
      .map((l) => l.trim().replace(/^retratos\//, ''))
      .filter((id) => ID.test(id))
      .sort()
      .reverse()
      .map((id) => ({ id, criado: Number(id.slice(0, 13)) }))
  }

  private poda(agente: string, pasta: string) {
    const velhos = this.lista(agente, pasta).slice(this.limites.retratosPorAgente)
    if (velhos.length === 0) return
    for (const v of velhos) this.git(agente, pasta, ['update-ref', '-d', `refs/retratos/${v.id}`])
    this.git(agente, pasta, ['gc', '--prune=now', '-q'])
  }

  private diff(agente: string, pasta: string, id: string) {
    if (!ID.test(id) || !this.lista(agente, pasta).some((r) => r.id === id)) return null
    const { grandes, repos } = this.varre(pasta)
    const atual = this.gravaArvoreAtual(agente, pasta, [...grandes, ...repos])
    if (!atual) return null
    const d = this.git(agente, pasta, [
      'diff-tree',
      '-r',
      '--no-renames',
      '-z',
      '--raw',
      `refs/retratos/${id}`,
      atual,
    ])
    if (!d.ok) return null
    const partes = d.out.split('\0').filter(Boolean)
    const itens: { s: string; caminho: string }[] = []
    for (let i = 0; i + 1 < partes.length; i += 2) {
      itens.push({ s: (partes[i] ?? '').trim().split(/\s+/).pop()?.[0] ?? '', caminho: partes[i + 1] ?? '' })
    }
    return itens
  }

  mudancas(agente: string, pasta: string, id: string): Mudancas | null {
    const itens = this.diff(agente, pasta, id)
    if (!itens) return null
    const m: Mudancas = { criados: [], alterados: [], apagados: [] }
    for (const i of itens) {
      if (i.s === 'A') m.criados.push(i.caminho)
      else if (i.s === 'D') m.apagados.push(i.caminho)
      else m.alterados.push(i.caminho)
    }
    return m
  }

  volta(agente: string, pasta: string, id: string, emExecucao: boolean): ResultadoVolta {
    if (emExecucao) return { ok: false, erro: 'Há uma execução rodando nesta pasta. Espere ela terminar.' }
    const itens = this.diff(agente, pasta, id)
    if (!itens) return { ok: false, erro: 'Esse ponto de volta não existe.' }
    const antes = this.tirar(agente, pasta)
    const base = realpathSync(pasta)
    const restaurados: string[] = []
    const removidos: string[] = []
    const recusados: string[] = []
    for (const i of itens) {
      const alvo = this.alvoSeguro(base, i.caminho)
      if (!alvo) {
        recusados.push(i.caminho)
        continue
      }
      if (i.s === 'A') {
        rmSync(alvo, { force: true, recursive: true })
        removidos.push(i.caminho)
        continue
      }
      const modo = this.git(agente, pasta, ['ls-tree', `refs/retratos/${id}`, '--', i.caminho]).out.split(
        ' ',
      )[0]
      if (modo === '120000' || modo === '160000') {
        recusados.push(i.caminho)
        continue
      }
      const blob = spawnSync(['git', 'cat-file', 'blob', `refs/retratos/${id}:${i.caminho}`], {
        env: { GIT_DIR: this.repo(agente), PATH: process.env.PATH ?? '' },
      })
      if (blob.exitCode !== 0) {
        recusados.push(i.caminho)
        continue
      }
      try {
        mkdirSync(dirname(alvo), { recursive: true })
        let atual: ReturnType<typeof lstatSync> | null = null
        try {
          atual = lstatSync(alvo)
        } catch {}
        if (atual?.isDirectory()) rmSync(alvo, { recursive: true, force: true })
        else if (atual) rmSync(alvo, { force: true })
        writeFileSync(alvo, blob.stdout, { mode: modo === '100755' ? 0o755 : 0o644, flag: 'wx' })
      } catch {
        recusados.push(i.caminho)
        continue
      }
      restaurados.push(i.caminho)
    }
    return { ok: true, antes: antes.ok ? antes.id : null, restaurados, removidos, recusados }
  }

  private alvoSeguro(base: string, caminho: string): string | null {
    if (!caminho || caminho.startsWith('/') || caminho.split('/').includes('..')) return null
    const alvo = resolve(base, caminho)
    if (alvo !== base && !alvo.startsWith(base + sep)) return null
    let atual = base
    for (const parte of relative(base, dirname(alvo)).split(sep).filter(Boolean)) {
      atual = join(atual, parte)
      if (!existsSync(atual)) break
      if (lstatSync(atual).isSymbolicLink() || !lstatSync(atual).isDirectory()) return null
    }
    return alvo
  }

  apaga(agente: string) {
    rmSync(this.repo(agente), { recursive: true, force: true })
  }
}
