import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import type { Banco } from '@broto/db'
import { type Id, mascaraValores } from '@broto/tipos'
import { aspas, validaContrato, validaMapa } from '@broto/tipos/contrato'
import type { Processo, VistaProcesso } from '@broto/tipos/processos'
import { ehPesado, freio, stashBarrado } from '../freio'
import { leArquivoInteiro } from '../leArquivoInteiro'
import {
  ambienteDoComando,
  ambienteLocal,
  type Contexto,
  entregaDoArquivo,
  type Ferramenta,
  guardaProva,
  LIMITE,
  obj,
  preparaComando,
  rodaNoAgente,
  str,
  texto,
} from './comum'

let explorador: string | null = null

async function codigoDoExplorador() {
  if (explorador) return explorador
  const r = await Bun.build({
    entrypoints: [join(import.meta.dir, '..', 'explorador.ts')],
    target: 'node',
    format: 'esm',
  })
  const saida = r.outputs[0]
  if (!r.success || !saida) throw new Error('could not build the explorer')
  explorador = await saida.text()
  return explorador
}

const gravaPeloComando = (ctx: Contexto, caminho: string, conteudo: string) =>
  rodaNoAgente(
    ctx,
    `mkdir -p "$(dirname ${aspas(caminho)})" && printf %s ${aspas(Buffer.from(conteudo).toString('base64'))} | base64 -d > ${aspas(caminho)}`,
  )

const ocultosDoProcesso = new Map<string, (t: string) => string>()

export const SAIDA_RETIDA =
  '(output withheld: the process received keys from the vault and I could not fetch them to hide them)'

export async function mascaraDoProcesso(
  o: {
    db: Banco
    workspaceId: Id
    cofre?: (itemId: Id) => Promise<string | null>
    credencialGit?: () => Promise<string | null>
  },
  p: { id: string; segredos?: unknown; github?: unknown },
): Promise<((t: string) => string) | null> {
  const guardada = ocultosDoProcesso.get(p.id)
  if (guardada) return guardada
  const nomes = Array.isArray(p.segredos) ? p.segredos.map(String) : []
  if (!nomes.length && p.github !== true) return (t) => t
  const ocultos: string[] = []
  try {
    for (const n of nomes) {
      const it = o.db.itemCofrePorNome(o.workspaceId, n)
      const v = it && o.cofre ? await o.cofre(it.id) : null
      if (!v) return null
      ocultos.push(v)
    }
    if (p.github === true) {
      const token = o.credencialGit ? await o.credencialGit() : null
      if (!token) return null
      ocultos.push(token)
    }
  } catch {
    return null
  }
  const esconde = mascaraValores(ocultos)
  ocultosDoProcesso.set(p.id, esconde)
  return esconde
}

export function descreveProcesso(
  p: Pick<Processo, 'estado' | 'inicio' | 'fim' | 'codigo'>,
  agora = Date.now(),
) {
  const dur = (ms: number) =>
    ms < 60_000
      ? `${Math.round(ms / 1000)} s`
      : ms < 3_600_000
        ? `${Math.round(ms / 60_000)} min`
        : `${(ms / 3_600_000).toFixed(1)} h`
  if (p.estado === 'rodando') return `running for ${dur(agora - p.inicio)}`
  if (p.estado === 'terminou')
    return `finished with code ${p.codigo ?? '?'} in ${dur((p.fim ?? agora) - p.inicio)}`
  if (p.estado === 'parado') return 'stopped'
  return 'lost (the machine restarted or the process vanished)'
}

async function pedeProcesso<T>(
  ctx: Contexto,
  acao: { acao: 'listar' } | { acao: 'ver'; id: string; linhas: number } | { acao: 'parar'; id: string },
  local: () => T | Promise<T>,
): Promise<T> {
  if (!ctx.maquina) return local()
  const m = ctx.maquina
  if (!m.central.ligada(m.id)) throw new Error('your machine is off right now')
  return m.central.pede<T>(m.id, { tipo: 'processo', agente: ctx.agente.id, ...acao })
}

export const ORDEM = 3

export const ferramentas: Ferramenta[] = [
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
    risco: () => 'alto',
    titulo: (a) => `Explore the app${texto(a.pasta) ? ` in ${texto(a.pasta).slice(0, 60)}` : ''}`,
    deFora: () => 'explorer output',
    async executa(ctx, a) {
      const pasta = texto(a.pasta) || '.'
      const raizR = await rodaNoAgente(ctx, `cd ${aspas(pasta)} && git rev-parse --show-toplevel`)
      if (raizR.codigo !== 0) throw new Error(`${pasta} is not a git repository`)
      const raiz = raizR.saida.trim()
      const lido = await leArquivoInteiro((c) => rodaNoAgente(ctx, c), `cd ${aspas(raiz)} && `, 'broto.json')
      const v = validaContrato(JSON.parse(lido.codigo === 0 && lido.saida.trim() ? lido.saida : 'null'))
      if (!v.ok) throw new Error('the repository needs a valid broto.json, with a map and proofs')
      const { mapa, provas } = v.contrato
      if (!mapa || !provas)
        throw new Error('broto.json needs "mapa" and "provas" (the address of the screens)')
      const queRoda = {
        construir: provas.construir ?? '',
        iniciar: provas.iniciar ?? '',
        antes_de_abrir: provas.antesDeAbrir ?? '',
      }
      const conferidos = Object.entries(queRoda).every(([k, esperado]) => texto(a[k]) === esperado)
      if (!conferidos)
        throw new Error(
          `These broto.json commands will run on your machine. Call explorar_app again passing them, identical, so the person sees them in the request: ${JSON.stringify(queRoda)} (address: ${provas.endereco})`,
        )
      const mapaLido = await rodaNoAgente(ctx, `cd ${aspas(raiz)} && cat ${aspas(mapa)}`)
      const m = validaMapa(
        JSON.parse(mapaLido.codigo === 0 && mapaLido.saida.trim() ? mapaLido.saida : 'null'),
      )
      if (!m.ok) throw new Error(`the function map is invalid: ${m.erros.slice(0, 3).join('; ')}`)
      const pedidas = Array.isArray(a.funcoes) ? a.funcoes.map(String) : []
      const funcoes = (
        pedidas.length ? m.mapa.funcoes.filter((f) => pedidas.includes(f.id)) : m.mapa.funcoes
      ).map((f) => ({ id: f.id, rota: f.rota }))
      if (!funcoes.length) throw new Error('no function in the map with those ids')
      const saida = `provas/explorador-${ctx.execucao.id.slice(0, 8)}`
      const opcoes = {
        endereco: provas.endereco,
        funcoes,
        saida,
        raiz,
        cliques: typeof a.cliques === 'number' ? Math.max(0, Math.min(20, a.cliques)) : 6,
        ...(provas.antesDeAbrir ? { antesDeAbrir: provas.antesDeAbrir } : {}),
      }
      const g1 = await gravaPeloComando(ctx, '.broto/explorador.mjs', await codigoDoExplorador())
      const g2 = await gravaPeloComando(ctx, '.broto/explorador.json', JSON.stringify(opcoes))
      if (g1.codigo !== 0 || g2.codigo !== 0) throw new Error('could not bring the explorer to your folder')
      const corre =
        '(command -v bun >/dev/null && bun .broto/explorador.mjs .broto/explorador.json || node .broto/explorador.mjs .broto/explorador.json)'
      const passos = [
        provas.construir ? `(cd ${aspas(raiz)} && ${provas.construir}) >/dev/null 2>&1` : '',
        provas.iniciar
          ? `(cd ${aspas(raiz)} && ${provas.iniciar}) >/dev/null 2>&1 & app=$!; sleep 8; ${corre}; kill $app 2>/dev/null; true`
          : corre,
      ].filter(Boolean)
      const r = await rodaNoAgente(ctx, passos.join(' && '), { segundos: 900 })
      const ultima = r.saida.trim().split('\n').at(-1) ?? ''
      let tiros: { funcao: string; tema: string; tela: string; arquivo: string; erros: string[] }[]
      try {
        const lidoJson = JSON.parse(ultima) as typeof tiros | { erro: string }
        if (!Array.isArray(lidoJson)) throw new Error(lidoJson.erro)
        tiros = lidoJson
      } catch (e) {
        throw new Error(`the explorer did not finish: ${(e as Error).message || r.saida.slice(-800)}`)
      }
      const comErro = tiros.filter((t) => t.erros.length)
      const nomes = new Map(m.mapa.funcoes.map((f) => [f.id, f.nome]))
      if (ctx.execucao.tarefaId && ctx.db.tarefa(ctx.execucao.tarefaId))
        for (const t of comErro.slice(0, 6)) {
          const e = await entregaDoArquivo(
            ctx,
            `${saida}/${t.arquivo.split('/').at(-1)}`,
            `${nomes.get(t.funcao) ?? t.funcao} with an error`,
          )
          guardaProva(ctx, {
            tipo: 'imagem',
            titulo: `${nomes.get(t.funcao) ?? t.funcao}: ${t.erros[0]?.slice(0, 80) ?? ''}`,
            entregaId: e.id,
            funcao: t.funcao,
          })
        }
      const funcoesComErro = [...new Set(comErro.map((t) => t.funcao))]
      return [
        `Explored ${funcoes.length} function(s): ${tiros.length} screenshots in ${saida}.`,
        funcoesComErro.length
          ? `${funcoesComErro.length} with errors:\n${funcoesComErro
              .map((f) => {
                const t = comErro.filter((x) => x.funcao === f)
                return `- ${nomes.get(f) ?? f} (${f}), ${t.map((x) => `${x.tela} ${x.tema}`).join(', ')}:\n  ${[...new Set(t.flatMap((x) => x.erros))].slice(0, 5).join('\n  ')}`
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
    risco: () => 'alto',
    titulo: (a) => `Start \`${texto(a.comando).slice(0, 80)}\` in the background`,
    async executa(ctx, a) {
      const comando = texto(a.comando).trim()
      if (!comando) throw new Error('missing the command')
      const semStash = stashBarrado(comando)
      if (semStash) throw new Error(semStash)
      const pesado = ehPesado(comando)
      const chave = ctx.maquina?.id ?? 'local'
      const reserva = `proc:${crypto.randomUUID()}`
      if (
        pesado &&
        !(await freio.espera(chave, reserva, ctx.agente.nome, comando, {
          sinal: ctx.sinal,
          maxMs: 5 * 60_000,
        }))
      )
        throw new Error(
          `the machine is busy with heavy commands (${freio.quemUsa(chave).join('; ') || 'other agents'}) and no slot opened within 5 minutes. Nothing was started: try again later.`,
        )
      const executado = preparaComando(ctx, comando, pesado)
      const { env, segredosUsados, esconde } = await ambienteDoComando(ctx, a)
      const nome = texto(a.nome).trim().slice(0, 80) || undefined
      const marcas = {
        ...(Array.isArray(a.segredos) && a.segredos.length ? { segredos: a.segredos.map(String) } : {}),
        ...(segredosUsados.includes('Team GitHub') ? { github: true } : {}),
      }
      let p: Processo
      try {
        if (ctx.maquina) {
          const m = ctx.maquina
          if (!m.central.ligada(m.id)) throw new Error('your machine is off right now')
          p = await m.central.pede<Processo>(m.id, {
            tipo: 'processo',
            agente: ctx.agente.id,
            acao: 'iniciar',
            comando: executado,
            env,
            ...(nome ? { nome } : {}),
            ...marcas,
          })
        } else {
          if (!ctx.processos) throw new Error('background processes are not available here')
          await mkdir(ctx.pasta, { recursive: true })
          p = ctx.processos.inicia({
            agente: ctx.agente.id,
            pasta: ctx.pasta,
            comando: executado,
            ...(nome ? { nome } : {}),
            ...marcas,
            env: ambienteLocal(ctx.pasta, process.env, env),
          })
        }
      } catch (erro) {
        freio.libera(reserva)
        throw erro
      }
      if (pesado) freio.passaReservaParaProcesso(reserva, p.id)
      ocultosDoProcesso.set(p.id, esconde)
      ctx.db.registra({
        workspaceId: ctx.agente.workspaceId,
        tipo: 'comando.processo',
        atorTipo: 'agente',
        atorId: ctx.agente.id,
        resumo: `${ctx.agente.nome} started \`${esconde(comando).slice(0, 80)}\` in the background`,
        dados: {
          execucaoId: ctx.execucao.id,
          processo: p.id,
          comando: esconde(comando).slice(0, 2000),
          segredos: segredosUsados,
          onde: ctx.maquina ? 'maquina' : 'local',
        },
      })
      const avisa = a.avisar_ao_terminar !== false
      if (avisa)
        ctx.db.criaVigia({
          workspaceId: ctx.agente.workspaceId,
          agenteId: ctx.agente.id,
          conversaId: ctx.execucao.conversaId,
          threadId: ctx.execucao.threadId,
          pessoaId: ctx.execucao.pessoaId,
          tipo: 'processo',
          alvo: {
            processo: p.id,
            nome: p.nome,
            ...marcas,
            ...(ctx.maquina ? { maquina: ctx.maquina.id } : {}),
          },
          motivo: `the process ${p.nome} finishes`,
          proximaEm: Date.now() + 10_000,
          expiraEm: Date.now() + 7 * 86_400_000,
        })
      return `Process ${p.id} (${p.nome}) running in the background, pid ${p.pid}.${
        avisa ? ' You will be woken here when it finishes.' : ''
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
    risco: () => 'baixo',
    titulo: (a) => (texto(a.id) ? `View the process ${texto(a.id)}` : 'List processes'),
    deFora: () => 'process output',
    async executa(ctx, a) {
      const id = texto(a.id).trim()
      if (!id) {
        const lista = await pedeProcesso<{ processos: Processo[] }>(ctx, { acao: 'listar' }, () => ({
          processos: ctx.processos?.lista(ctx.agente.id, ctx.pasta) ?? [],
        }))
        if (!lista.processos.length) return 'You have no background processes.'
        return lista.processos
          .slice(-20)
          .reverse()
          .map((p) => `${p.id} · ${p.nome} · ${descreveProcesso(p)}`)
          .join('\n')
      }
      const linhas = Math.max(1, Math.min(Number(a.linhas) || 80, 400))
      const v = await pedeProcesso<VistaProcesso>(ctx, { acao: 'ver', id, linhas }, () => {
        if (!ctx.processos) throw new Error('that process does not exist')
        return ctx.processos.ve(ctx.agente.id, ctx.pasta, id, linhas)
      })
      const esconde = await mascaraDoProcesso(
        {
          db: ctx.db,
          workspaceId: ctx.agente.workspaceId,
          ...(ctx.cofre ? { cofre: ctx.cofre } : {}),
          ...(ctx.credencialGit ? { credencialGit: ctx.credencialGit } : {}),
        },
        v,
      )
      const saida = esconde ? esconde(v.saida).slice(-LIMITE) : SAIDA_RETIDA
      return `${v.nome} · ${descreveProcesso(v)}${v.portas.length ? ` · ports ${v.portas.join(', ')}` : ''}\n${
        saida || '(no output yet)'
      }`
    },
  },
  {
    nome: 'processo_parar',
    grupo: 'comandos',
    nivel: 'escrever',
    descricao: 'Stops one of your background processes, with everything it opened.',
    parametros: obj({ id: str('the process id') }, ['id']),
    risco: () => 'baixo',
    titulo: (a) => `Stop the process ${texto(a.id)}`,
    async executa(ctx, a) {
      const id = texto(a.id).trim()
      const p = await pedeProcesso<Processo>(ctx, { acao: 'parar', id }, () => {
        if (!ctx.processos) throw new Error('that process does not exist')
        return ctx.processos.para(ctx.agente.id, ctx.pasta, id)
      })
      freio.libera(id)
      for (const v of ctx.db.vigiasDoAgente(ctx.agente.id))
        if (v.tipo === 'processo' && v.alvo.processo === id)
          ctx.db.atualizaVigia(v.id, { estado: 'cancelada' })
      return `${p.nome}: ${descreveProcesso(p)}.`
    },
  },
]
