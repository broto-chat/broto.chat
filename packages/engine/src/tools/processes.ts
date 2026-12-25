import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import type { Db } from '@broto/db'
import { type Id, valueMask } from '@broto/types'
import { quotes, validateContract, validateMap } from '@broto/types/contract'
import type { Process, SeenProcess } from '@broto/types/processes'
import { blockedStash, brake, isHeavy } from '../brake'
import { readIntegerFile } from '../readIntegerFile'
import {
  type Context,
  commandEnvironment,
  fileDelivery,
  LIMIT,
  localEnvironment,
  obj,
  onAir,
  prepareCommand,
  runInAgent,
  saveProof,
  str,
  type Tool,
  text,
} from './common'

let explorer: string | null = null

async function explorerCode() {
  if (explorer) return explorer
  const r = await Bun.build({
    entrypoints: [join(import.meta.dir, '..', 'explorer.ts')],
    target: 'node',
    format: 'esm',
  })
  const output = r.outputs[0]
  if (!r.success || !output) throw new Error('could not build the explorer')
  explorer = await output.text()
  return explorer
}

const recordCommandByThe = (ctx: Context, path: string, content: string) =>
  runInAgent(
    ctx,
    `mkdir -p "$(dirname ${quotes(path)})" && printf %s ${quotes(Buffer.from(content).toString('base64'))} | base64 -d > ${quotes(path)}`,
  )

const processHidden = new Map<string, (t: string) => string>()

export const RETAINED_OUTPUT =
  '(output withheld: the process received keys from the vault and I could not fetch them to hide them)'

export async function processMask(
  o: {
    db: Db
    workspaceId: Id
    cofre?: (itemId: Id) => Promise<string | null>
    credencialGit?: () => Promise<string | null>
  },
  p: { id: string; segredos?: unknown; github?: unknown },
): Promise<((t: string) => string) | null> {
  const saved = processHidden.get(p.id)
  if (saved) return saved
  const names = Array.isArray(p.segredos) ? p.segredos.map(String) : []
  if (!names.length && p.github !== true) return (t) => t
  const concealed: string[] = []
  try {
    for (const n of names) {
      const it = o.db.vaultItemByName(o.workspaceId, n)
      const v = it && o.cofre ? await o.cofre(it.id) : null
      if (!v) return null
      concealed.push(v)
    }
    if (p.github === true) {
      const token = o.credencialGit ? await o.credencialGit() : null
      if (!token) return null
      concealed.push(token)
    }
  } catch {
    return null
  }
  const hide = valueMask(concealed)
  processHidden.set(p.id, hide)
  return hide
}

export function describeProcess(p: Pick<Process, 'estado' | 'inicio' | 'fim' | 'codigo'>, now = Date.now()) {
  const duration = (ms: number) =>
    ms < 60_000
      ? `${Math.round(ms / 1000)} s`
      : ms < 3_600_000
        ? `${Math.round(ms / 60_000)} min`
        : `${(ms / 3_600_000).toFixed(1)} h`
  if (p.estado === 'rodando') return `running for ${duration(now - p.inicio)}`
  if (p.estado === 'terminou')
    return `finished with code ${p.codigo ?? '?'} in ${duration((p.fim ?? now) - p.inicio)}`
  if (p.estado === 'parado') return 'stopped'
  return 'lost (the machine restarted or the process vanished)'
}

async function requestProcess<T>(
  ctx: Context,
  action: { acao: 'listar' } | { acao: 'ver'; id: string; linhas: number } | { acao: 'parar'; id: string },
  local: () => T | Promise<T>,
): Promise<T> {
  if (!ctx.maquina) return local()
  const m = ctx.maquina
  await onAir(m, { sinal: ctx.sinal })
  return m.central.request<T>(m.id, { tipo: 'processo', agente: ctx.agente.id, ...action })
}

export const PROCESSES_ORDER = 3

export const processesTools: Tool[] = [
  {
    nome: 'explorar_app',
    grupo: 'comandos',
    nivel: 'escrever',
    descricao:
      'Uses the app the way a person would and reports what breaks: opens each function in the function map in a headless Chrome, takes screenshots (light and dark, desktop and mobile), ' +
      'clicks whatever can be clicked (never what deletes, pays, sends or signs out) and collects the console errors. Reads from broto.json the address of the proofs, how to build and how to start the app. ' +
      'Only point it at a test or demo environment, never production. When you find an error: one task per problem, preparar_copia, fix the cause, verificar_projeto and anexar_prova.',
    parametros: obj(
      {
        pasta: str('the repository folder inside yours; default: your folder'),
        funcoes: { type: 'array', items: { type: 'string' }, description: 'map ids; default: all' },
        cliques: { type: 'number', description: 'clicks per screen; default 6, 0 only takes screenshots' },
        construir: str(
          'the "construir" of the broto.json proofs, identical, so the person sees it in the request; empty if there is none',
        ),
        iniciar: str('the "iniciar" of the broto.json proofs, identical; empty if there is none'),
        antes_de_abrir: str('the "antesDeAbrir" of the broto.json proofs, identical; empty if there is none'),
      },
      [],
    ),
    risco: () => 'high',
    titulo: (a, t) =>
      a.pasta ? t('titulo.app.explorarEm', { pasta: text(a.pasta).slice(0, 60) }) : t('titulo.app.explorar'),
    deFora: () => 'explorer output',
    async executa(ctx, a) {
      const folder = text(a.pasta) || '.'
      const rRoot = await runInAgent(ctx, `cd ${quotes(folder)} && git rev-parse --show-toplevel`)
      if (rRoot.codigo !== 0) throw new Error(`${folder} is not a git repository`)
      const root = rRoot.saida.trim()
      const read = await readIntegerFile((c) => runInAgent(ctx, c), `cd ${quotes(root)} && `, 'broto.json')
      const v = validateContract(JSON.parse(read.codigo === 0 && read.saida.trim() ? read.saida : 'null'))
      if (!v.ok) throw new Error('the repository needs a valid broto.json, with a map and proofs')
      const { mapa, provas } = v.contrato
      if (!mapa || !provas)
        throw new Error('broto.json needs "mapa" and "provas" (the address of the screens)')
      const thatRun = {
        construir: provas.construir ?? '',
        iniciar: provas.iniciar ?? '',
        antes_de_abrir: provas.antesDeAbrir ?? '',
      }
      const checked = Object.entries(thatRun).every(([k, expected]) => text(a[k]) === expected)
      if (!checked)
        throw new Error(
          `These broto.json commands will run on your machine. Call explorar_app again passing them, identical, so the person sees them in the request: ${JSON.stringify(thatRun)} (address: ${provas.endereco})`,
        )
      const readMap = await runInAgent(ctx, `cd ${quotes(root)} && cat ${quotes(mapa)}`)
      const m = validateMap(JSON.parse(readMap.codigo === 0 && readMap.saida.trim() ? readMap.saida : 'null'))
      if (!m.ok) throw new Error(`the function map is invalid: ${m.erros.slice(0, 3).join('; ')}`)
      const requested = Array.isArray(a.funcoes) ? a.funcoes.map(String) : []
      const functions = (
        requested.length ? m.mapa.funcoes.filter((f) => requested.includes(f.id)) : m.mapa.funcoes
      ).map((f) => ({ id: f.id, rota: f.rota }))
      if (!functions.length) throw new Error('no function in the map with those ids')
      const output = `provas/explorador-${ctx.execucao.id.slice(0, 8)}`
      const options = {
        endereco: provas.endereco,
        funcoes: functions,
        saida: output,
        raiz: root,
        cliques: typeof a.cliques === 'number' ? Math.max(0, Math.min(20, a.cliques)) : 6,
        ...(provas.antesDeAbrir ? { antesDeAbrir: provas.antesDeAbrir } : {}),
      }
      const g1 = await recordCommandByThe(ctx, '.broto/explorador.mjs', await explorerCode())
      const g2 = await recordCommandByThe(ctx, '.broto/explorador.json', JSON.stringify(options))
      if (g1.codigo !== 0 || g2.codigo !== 0) throw new Error('could not bring the explorer to your folder')
      const runs =
        '(command -v bun >/dev/null && bun .broto/explorador.mjs .broto/explorador.json || node .broto/explorador.mjs .broto/explorador.json)'
      const steps = [
        provas.construir ? `(cd ${quotes(root)} && ${provas.construir}) >/dev/null 2>&1` : '',
        provas.iniciar
          ? `(cd ${quotes(root)} && ${provas.iniciar}) >/dev/null 2>&1 & app=$!; sleep 8; ${runs}; kill $app 2>/dev/null; true`
          : runs,
      ].filter(Boolean)
      const r = await runInAgent(ctx, steps.join(' && '), { segundos: 900 })
      const lastOne = r.saida.trim().split('\n').at(-1) ?? ''
      let shots: { funcao: string; tema: string; tela: string; arquivo: string; erros: string[] }[]
      try {
        const readJson = JSON.parse(lastOne) as typeof shots | { erro: string }
        if (!Array.isArray(readJson)) throw new Error(readJson.erro)
        shots = readJson
      } catch (e) {
        throw new Error(`the explorer did not finish: ${(e as Error).message || r.saida.slice(-800)}`)
      }
      const withError = shots.filter((t) => t.erros.length)
      const names = new Map(m.mapa.funcoes.map((f) => [f.id, f.nome]))
      if (ctx.execucao.tarefaId && ctx.db.task(ctx.execucao.tarefaId))
        for (const t of withError.slice(0, 6)) {
          const e = await fileDelivery(
            ctx,
            `${output}/${t.arquivo.split('/').at(-1)}`,
            `${names.get(t.funcao) ?? t.funcao} with an error`,
          )
          saveProof(ctx, {
            tipo: 'imagem',
            titulo: `${names.get(t.funcao) ?? t.funcao}: ${t.erros[0]?.slice(0, 80) ?? ''}`,
            entregaId: e.id,
            funcao: t.funcao,
          })
        }
      const functionsWithError = [...new Set(withError.map((t) => t.funcao))]
      return [
        `Explored ${functions.length} function(s): ${shots.length} screenshots in ${output}.`,
        functionsWithError.length
          ? `${functionsWithError.length} with errors:\n${functionsWithError
              .map((f) => {
                const t = withError.filter((x) => x.funcao === f)
                return `- ${names.get(f) ?? f} (${f}), ${t.map((x) => `${x.tela} ${x.tema}`).join(', ')}:\n  ${[...new Set(t.flatMap((x) => x.erros))].slice(0, 5).join('\n  ')}`
              })
              .join(
                '\n',
              )}\nFor each problem: one task, preparar_copia, fix the cause, verificar_projeto and anexar_prova with the before and after screenshot.`
          : 'No errors in the console or in the clicks.',
      ].join('\n')
    },
  },
  {
    nome: 'processo_iniciar',
    grupo: 'comandos',
    nivel: 'escrever',
    descricao:
      'Starts a command that keeps running in the background on your computer: development server ' +
      '(npm run dev), long build or tests, a big download. Returns right away with the id; read the output with ' +
      'processo_ver and stop it with processo_parar. By default you are woken in this conversation when it finishes, with the ' +
      'exit code and the last lines: do not check in a loop. For quick commands, use rodar_comando.',
    parametros: obj(
      {
        comando: str('the command'),
        nome: str('short name, like "site dev"'),
        avisar_ao_terminar: { type: 'boolean', description: 'wake you when it finishes; default yes' },
        segredos: { type: 'array', items: { type: 'string' }, description: 'names of vault keys' },
      },
      ['comando'],
    ),
    risco: () => 'high',
    titulo: (a, t) => t('titulo.processo.iniciar', { comando: text(a.comando).slice(0, 80) }),
    async executa(ctx, a) {
      const command = text(a.comando).trim()
      if (!command) throw new Error('missing the command')
      const withoutStash = blockedStash(command)
      if (withoutStash) throw new Error(withoutStash)
      const heavy = isHeavy(command)
      const key = ctx.maquina?.id ?? 'local'
      const reserve = `proc:${crypto.randomUUID()}`
      if (
        heavy &&
        !(await brake.wait(key, reserve, ctx.agente.nome, command, {
          sinal: ctx.sinal,
          maxMs: 5 * 60_000,
        }))
      )
        throw new Error(
          `the machine is busy with heavy commands (${brake.whoUse(key).join('; ') || 'other agents'}) and no slot opened within 5 minutes. Nothing was started: try again later.`,
        )
      const executed = prepareCommand(ctx, command, heavy)
      const { env, segredosUsados, esconde } = await commandEnvironment(ctx, a)
      const name = text(a.nome).trim().slice(0, 80) || undefined
      const marks = {
        ...(Array.isArray(a.segredos) && a.segredos.length ? { segredos: a.segredos.map(String) } : {}),
        ...(segredosUsados.includes('Team GitHub') ? { github: true } : {}),
      }
      let p: Process
      try {
        if (ctx.maquina) {
          const m = ctx.maquina
          await onAir(m, { sinal: ctx.sinal })
          p = await m.central.request<Process>(m.id, {
            tipo: 'processo',
            agente: ctx.agente.id,
            acao: 'iniciar',
            comando: executed,
            env,
            ...(name ? { nome: name } : {}),
            ...marks,
          })
        } else {
          if (!ctx.processos) throw new Error('background processes are not available here')
          await mkdir(ctx.pasta, { recursive: true })
          p = ctx.processos.start({
            agente: ctx.agente.id,
            pasta: ctx.pasta,
            comando: executed,
            ...(name ? { nome: name } : {}),
            ...marks,
            env: localEnvironment(ctx.pasta, process.env, env),
          })
        }
      } catch (error) {
        brake.release(reserve)
        throw error
      }
      if (heavy) brake.passReserveForProcess(reserve, p.id)
      processHidden.set(p.id, esconde)
      ctx.db.register({
        workspaceId: ctx.agente.workspaceId,
        tipo: 'comando.processo',
        atorTipo: 'agent',
        atorId: ctx.agente.id,
        resumo: `${ctx.agente.nome} started \`${esconde(command).slice(0, 80)}\` in the background`,
        dados: {
          execucaoId: ctx.execucao.id,
          processo: p.id,
          comando: esconde(command).slice(0, 2000),
          segredos: segredosUsados,
          onde: ctx.maquina ? 'maquina' : 'local',
        },
      })
      const notify = a.avisar_ao_terminar !== false
      if (notify)
        ctx.db.createWatcher({
          workspaceId: ctx.agente.workspaceId,
          agenteId: ctx.agente.id,
          conversaId: ctx.execucao.conversaId,
          threadId: ctx.execucao.threadId,
          pessoaId: ctx.execucao.pessoaId,
          tipo: 'process',
          alvo: {
            processo: p.id,
            nome: p.nome,
            ...marks,
            ...(ctx.maquina ? { maquina: ctx.maquina.id } : {}),
          },
          motivo: `the process ${p.nome} finishes`,
          proximaEm: Date.now() + 10_000,
          expiraEm: Date.now() + 7 * 86_400_000,
        })
      return `Process ${p.id} (${p.nome}) running in the background, pid ${p.pid}.${
        notify ? ' You will be woken here when it finishes.' : ''
      } See the output with processo_ver.`
    },
  },
  {
    nome: 'processo_ver',
    grupo: 'comandos',
    nivel: 'ler',
    descricao:
      'Shows the state of a background process (running, finished, stopped), the exit code, the ports ' +
      'it announced and the last lines of the output. Without an id, lists your processes.',
    parametros: obj({
      id: str('the process id; empty lists all'),
      linhas: { type: 'number', description: 'up to 400; default 80' },
    }),
    risco: () => 'low',
    titulo: (a, t) =>
      text(a.id) ? t('titulo.processo.ver', { id: text(a.id) }) : t('titulo.processo.listar'),
    deFora: () => 'process output',
    async executa(ctx, a) {
      const id = text(a.id).trim()
      if (!id) {
        const list = await requestProcess<{ processos: Process[] }>(ctx, { acao: 'listar' }, () => ({
          processos: ctx.processos?.list(ctx.agente.id, ctx.pasta) ?? [],
        }))
        if (!list.processos.length) return 'You have no background processes.'
        return list.processos
          .slice(-20)
          .reverse()
          .map((p) => `${p.id} · ${p.nome} · ${describeProcess(p)}`)
          .join('\n')
      }
      const lines = Math.max(1, Math.min(Number(a.linhas) || 80, 400))
      const v = await requestProcess<SeenProcess>(ctx, { acao: 'ver', id, linhas: lines }, () => {
        if (!ctx.processos) throw new Error('that process does not exist')
        return ctx.processos.sees(ctx.agente.id, ctx.pasta, id, lines)
      })
      const hide = await processMask(
        {
          db: ctx.db,
          workspaceId: ctx.agente.workspaceId,
          ...(ctx.cofre ? { cofre: ctx.cofre } : {}),
          ...(ctx.credencialGit ? { credencialGit: ctx.credencialGit } : {}),
        },
        v,
      )
      const output = hide ? hide(v.saida).slice(-LIMIT) : RETAINED_OUTPUT
      return `${v.nome} · ${describeProcess(v)}${v.portas.length ? ` · ports ${v.portas.join(', ')}` : ''}\n${
        output || '(no output yet)'
      }`
    },
  },
  {
    nome: 'processo_parar',
    grupo: 'comandos',
    nivel: 'escrever',
    descricao: 'Stops one of your background processes, with everything it opened.',
    parametros: obj({ id: str('the process id') }, ['id']),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.processo.parar', { id: text(a.id) }),
    async executa(ctx, a) {
      const id = text(a.id).trim()
      const p = await requestProcess<Process>(ctx, { acao: 'parar', id }, () => {
        if (!ctx.processos) throw new Error('that process does not exist')
        return ctx.processos.target(ctx.agente.id, ctx.pasta, id)
      })
      brake.release(id)
      for (const v of ctx.db.agentWatchers(ctx.agente.id))
        if (v.tipo === 'process' && v.alvo.processo === id) ctx.db.updateWatcher(v.id, { estado: 'canceled' })
      return `${p.nome}: ${describeProcess(p)}.`
    },
  },
]
