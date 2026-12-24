import { quotes } from '@broto/tipos/contract'
import { anotaAutor } from './autoriaPr'
import { pastaDoComando, repositorioDoRemoto } from './contratoProjeto'
import { type Contexto, rodaNoAgente } from './ferramentas/comum'

export interface PushVisto {
  pasta: string
  remoto: string
  ramos: string[]
  usaAtual: boolean
}

const PUSH = /(?:^|[\s;&|(])git((?:\s+-[Cc]\s+\S+|\s+-{1,2}[\w-]+(?:=\S+)?)*)\s+push\b([^;&|\n)]*)/g

const semAspas = (t: string) => t.replace(/^["']|["']$/g, '')

const OPCOES_COM_VALOR = new Set(['--repo', '--receive-pack', '--exec', '--push-option', '-o', '--signed'])

function ramoDoRefspec(refspec: string): string | null {
  const limpo = refspec.replace(/^\+/, '')
  const destino = limpo.includes(':') ? limpo.slice(limpo.indexOf(':') + 1) : limpo
  const ramo = destino.replace(/^refs\/heads\//, '')
  if (!ramo || ramo.startsWith('refs/')) return null
  return ramo
}

export function pushesDoComando(comando: string): PushVisto[] {
  const vistos: PushVisto[] = []
  for (const m of comando.matchAll(PUSH)) {
    const antes = m[1] ?? ''
    const dirC = /-C\s+(\S+)/.exec(antes)?.[1]
    const base = pastaDoComando(comando)
    const pasta = dirC ? (base === '.' ? semAspas(dirC) : `${base}/${semAspas(dirC)}`) : base
    const tokens = (m[2] ?? '').trim().split(/\s+/).filter(Boolean).map(semAspas)
    const posicionais: string[] = []
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i] as string
      if (t.startsWith('-')) {
        if (OPCOES_COM_VALOR.has(t)) i++
        continue
      }
      posicionais.push(t)
    }
    const [remoto = '', ...refspecs] = posicionais
    const ramos: string[] = []
    let usaAtual = refspecs.length === 0
    for (const r of refspecs) {
      const ramo = ramoDoRefspec(r)
      if (ramo === 'HEAD' || r === 'HEAD' || r.startsWith('HEAD:')) usaAtual = true
      if (ramo && ramo !== 'HEAD') ramos.push(ramo)
    }
    vistos.push({ pasta, remoto, ramos, usaAtual })
  }
  return vistos
}

export async function anotaPushes(ctx: Contexto, comando: string) {
  for (const p of pushesDoComando(comando)) {
    const remoto = p.remoto || 'origin'
    const r = await rodaNoAgente(
      ctx,
      `cd ${quotes(p.pasta)} && git rev-parse --abbrev-ref HEAD && (git rev-parse --abbrev-ref --symbolic-full-name @{u} 2>/dev/null || echo) && (git remote get-url ${quotes(remoto)} 2>/dev/null || echo ${quotes(remoto)})`,
    ).catch(() => null)
    if (r?.codigo !== 0) continue
    const [atual = '', upstream = '', url = ''] = r.saida.split('\n').map((l) => l.trim())
    const repositorio = repositorioDoRemoto(url)
    if (!repositorio) continue
    const ramos = new Set(p.ramos)
    if (p.usaAtual && atual && atual !== 'HEAD') ramos.add(atual)
    if (p.usaAtual && upstream.includes('/')) ramos.add(upstream.slice(upstream.indexOf('/') + 1))
    for (const ramo of ramos)
      anotaAutor(ctx.db, 'pushed', {
        workspaceId: ctx.agente.workspaceId,
        repositorio,
        agenteId: ctx.agente.id,
        ramo,
      })
  }
}
