import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import type { Banco } from '@broto/db'
import type { Id } from '@broto/tipos'
import { aspas, validaContrato, validaMapa } from '@broto/tipos/contrato'
import type { Processo, VistaProcesso } from '@broto/tipos/processos'
import { ehPesado, freio, stashBarrado } from '../freio'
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
  if (!r.success || !saida) throw new Error('não consegui montar o explorador')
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
  '(a saída fica retida: o processo recebeu chaves do cofre e não consegui buscá-las para escondê-las)'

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
  const esconde = (t: string) => ocultos.reduce((x, v) => (v.length >= 4 ? x.split(v).join('••••') : x), t)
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
  if (p.estado === 'rodando') return `rodando há ${dur(agora - p.inicio)}`
  if (p.estado === 'terminou')
    return `terminou com código ${p.codigo ?? '?'} em ${dur((p.fim ?? agora) - p.inicio)}`
  if (p.estado === 'parado') return 'parado'
  return 'perdido (a máquina reiniciou ou o processo sumiu)'
}

async function pedeProcesso<T>(
  ctx: Contexto,
  acao: { acao: 'listar' } | { acao: 'ver'; id: string; linhas: number } | { acao: 'parar'; id: string },
  local: () => T | Promise<T>,
): Promise<T> {
  if (!ctx.maquina) return local()
  const m = ctx.maquina
  if (!m.central.ligada(m.id)) throw new Error('a sua máquina está desligada agora')
  return m.central.pede<T>(m.id, { tipo: 'processo', agente: ctx.agente.id, ...acao })
}

export const ORDEM = 3

export const ferramentas: Ferramenta[] = [
  {
    nome: 'explorar_app',
    grupo: 'comandos',
    nivel: 'escrever',
    descricao:
      'Usa o app como uma pessoa usaria e conta o que quebra: abre cada função do mapa de funções num Chrome sem tela, tira prints (claro e escuro, computador e celular), ' +
      'clica no que dá para clicar (nunca no que apaga, paga, envia ou sai) e junta os erros do console. Lê do broto.json o endereço das provas, como montar e como subir o app. ' +
      'Só aponte para um ambiente de teste ou de demonstração, nunca para produção. Ao achar erro: uma tarefa por problema, preparar_copia, corrigir a causa, verificar_projeto e anexar_prova.',
    parametros: obj(
      {
        pasta: str('a pasta do repositório dentro da sua; padrão: a sua pasta'),
        funcoes: { type: 'array', items: { type: 'string' }, description: 'ids do mapa; padrão: todas' },
        cliques: { type: 'number', description: 'cliques por tela; padrão 6, 0 só tira prints' },
        construir: str(
          'o "construir" das provas do broto.json, igual, para a pessoa ver no pedido; vazio se não houver',
        ),
        iniciar: str('o "iniciar" das provas do broto.json, igual; vazio se não houver'),
        antes_de_abrir: str('o "antesDeAbrir" das provas do broto.json, igual; vazio se não houver'),
      },
      [],
    ),
    risco: () => 'alto',
    titulo: (a) => `Explorar o app${texto(a.pasta) ? ` de ${texto(a.pasta).slice(0, 60)}` : ''}`,
    deFora: () => 'saída do explorador',
    async executa(ctx, a) {
      const pasta = texto(a.pasta) || '.'
      const raizR = await rodaNoAgente(ctx, `cd ${aspas(pasta)} && git rev-parse --show-toplevel`)
      if (raizR.codigo !== 0) throw new Error(`${pasta} não é um repositório git`)
      const raiz = raizR.saida.trim()
      const lido = await rodaNoAgente(ctx, `cd ${aspas(raiz)} && cat broto.json`)
      const v = validaContrato(JSON.parse(lido.codigo === 0 && lido.saida.trim() ? lido.saida : 'null'))
      if (!v.ok) throw new Error('o repositório precisa de um broto.json válido, com mapa e provas')
      const { mapa, provas } = v.contrato
      if (!mapa || !provas)
        throw new Error('o broto.json precisa de "mapa" e "provas" (o endereço das telas)')
      const queRoda = {
        construir: provas.construir ?? '',
        iniciar: provas.iniciar ?? '',
        antes_de_abrir: provas.antesDeAbrir ?? '',
      }
      const conferidos = Object.entries(queRoda).every(([k, esperado]) => texto(a[k]) === esperado)
      if (!conferidos)
        throw new Error(
          `Estes comandos do broto.json vão rodar na sua máquina. Chame explorar_app de novo passando-os, iguais, para a pessoa ver no pedido: ${JSON.stringify(queRoda)} (endereço: ${provas.endereco})`,
        )
      const mapaLido = await rodaNoAgente(ctx, `cd ${aspas(raiz)} && cat ${aspas(mapa)}`)
      const m = validaMapa(
        JSON.parse(mapaLido.codigo === 0 && mapaLido.saida.trim() ? mapaLido.saida : 'null'),
      )
      if (!m.ok) throw new Error(`o mapa de funções está inválido: ${m.erros.slice(0, 3).join('; ')}`)
      const pedidas = Array.isArray(a.funcoes) ? a.funcoes.map(String) : []
      const funcoes = (
        pedidas.length ? m.mapa.funcoes.filter((f) => pedidas.includes(f.id)) : m.mapa.funcoes
      ).map((f) => ({ id: f.id, rota: f.rota }))
      if (!funcoes.length) throw new Error('nenhuma função do mapa com esses ids')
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
      if (g1.codigo !== 0 || g2.codigo !== 0)
        throw new Error('não consegui levar o explorador para a sua pasta')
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
        throw new Error(`o explorador não terminou: ${(e as Error).message || r.saida.slice(-800)}`)
      }
      const comErro = tiros.filter((t) => t.erros.length)
      const nomes = new Map(m.mapa.funcoes.map((f) => [f.id, f.nome]))
      if (ctx.execucao.tarefaId && ctx.db.tarefa(ctx.execucao.tarefaId))
        for (const t of comErro.slice(0, 6)) {
          const e = await entregaDoArquivo(
            ctx,
            `${saida}/${t.arquivo.split('/').at(-1)}`,
            `${nomes.get(t.funcao) ?? t.funcao} com erro`,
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
        `Explorei ${funcoes.length} função(ões): ${tiros.length} prints em ${saida}.`,
        funcoesComErro.length
          ? `${funcoesComErro.length} com erro:\n${funcoesComErro
              .map((f) => {
                const t = comErro.filter((x) => x.funcao === f)
                return `- ${nomes.get(f) ?? f} (${f}), ${t.map((x) => `${x.tela} ${x.tema}`).join(', ')}:\n  ${[...new Set(t.flatMap((x) => x.erros))].slice(0, 5).join('\n  ')}`
              })
              .join(
                '\n',
              )}\nPara cada problema: uma tarefa, preparar_copia, corrigir a causa, verificar_projeto e anexar_prova com o print de antes e depois.`
          : 'Nenhum erro no console nem nos cliques.',
      ].join('\n')
    },
  },
  {
    nome: 'processo_iniciar',
    grupo: 'comandos',
    nivel: 'escrever',
    descricao:
      'Inicia um comando que continua rodando em segundo plano no seu computador: servidor de desenvolvimento ' +
      '(npm run dev), build ou testes demorados, um download grande. Volta na hora com o id; leia a saída com ' +
      'processo_ver e pare com processo_parar. Por padrão você é acordado nesta conversa quando ele terminar, com o ' +
      'código e as últimas linhas: não fique conferindo em loop. Para comandos rápidos, use rodar_comando.',
    parametros: obj(
      {
        comando: str('o comando'),
        nome: str('nome curto, como "dev do site"'),
        avisar_ao_terminar: { type: 'boolean', description: 'acordar você quando terminar; padrão sim' },
        segredos: { type: 'array', items: { type: 'string' }, description: 'nomes de chaves do cofre' },
      },
      ['comando'],
    ),
    risco: () => 'alto',
    titulo: (a) => `Iniciar \`${texto(a.comando).slice(0, 80)}\` em segundo plano`,
    async executa(ctx, a) {
      const comando = texto(a.comando).trim()
      if (!comando) throw new Error('falta o comando')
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
          `a máquina está ocupada com comandos pesados (${freio.quemUsa(chave).join('; ') || 'outros agentes'}) e a vaga não abriu em 5 minutos. Nada foi iniciado: tente de novo mais tarde.`,
        )
      const executado = preparaComando(ctx, comando, pesado)
      const { env, segredosUsados, esconde } = await ambienteDoComando(ctx, a)
      const nome = texto(a.nome).trim().slice(0, 80) || undefined
      const marcas = {
        ...(Array.isArray(a.segredos) && a.segredos.length ? { segredos: a.segredos.map(String) } : {}),
        ...(segredosUsados.includes('GitHub do time') ? { github: true } : {}),
      }
      let p: Processo
      try {
        if (ctx.maquina) {
          const m = ctx.maquina
          if (!m.central.ligada(m.id)) throw new Error('a sua máquina está desligada agora')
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
          if (!ctx.processos) throw new Error('processos em segundo plano não estão disponíveis aqui')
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
        resumo: `${ctx.agente.nome} iniciou \`${esconde(comando).slice(0, 80)}\` em segundo plano`,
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
          motivo: `o processo ${p.nome} terminar`,
          proximaEm: Date.now() + 10_000,
          expiraEm: Date.now() + 7 * 86_400_000,
        })
      return `Processo ${p.id} (${p.nome}) rodando em segundo plano, pid ${p.pid}.${
        avisa ? ' Você será acordado aqui quando ele terminar.' : ''
      } Veja a saída com processo_ver.`
    },
  },
  {
    nome: 'processo_ver',
    grupo: 'comandos',
    nivel: 'ler',
    descricao:
      'Mostra o estado de um processo em segundo plano (rodando, terminou, parado), o código de saída, as portas ' +
      'que ele anunciou e as últimas linhas da saída. Sem id, lista os seus processos.',
    parametros: obj({
      id: str('o id do processo; vazio lista todos'),
      linhas: { type: 'number', description: 'até 400; padrão 80' },
    }),
    risco: () => 'baixo',
    titulo: (a) => (texto(a.id) ? `Ver o processo ${texto(a.id)}` : 'Listar processos'),
    deFora: () => 'saída de processo',
    async executa(ctx, a) {
      const id = texto(a.id).trim()
      if (!id) {
        const lista = await pedeProcesso<{ processos: Processo[] }>(ctx, { acao: 'listar' }, () => ({
          processos: ctx.processos?.lista(ctx.agente.id, ctx.pasta) ?? [],
        }))
        if (!lista.processos.length) return 'Você não tem processos em segundo plano.'
        return lista.processos
          .slice(-20)
          .reverse()
          .map((p) => `${p.id} · ${p.nome} · ${descreveProcesso(p)}`)
          .join('\n')
      }
      const linhas = Math.max(1, Math.min(Number(a.linhas) || 80, 400))
      const v = await pedeProcesso<VistaProcesso>(ctx, { acao: 'ver', id, linhas }, () => {
        if (!ctx.processos) throw new Error('esse processo não existe')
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
      return `${v.nome} · ${descreveProcesso(v)}${v.portas.length ? ` · portas ${v.portas.join(', ')}` : ''}\n${
        saida || '(sem saída ainda)'
      }`
    },
  },
  {
    nome: 'processo_parar',
    grupo: 'comandos',
    nivel: 'escrever',
    descricao: 'Para um processo em segundo plano seu, com tudo o que ele abriu.',
    parametros: obj({ id: str('o id do processo') }, ['id']),
    risco: () => 'baixo',
    titulo: (a) => `Parar o processo ${texto(a.id)}`,
    async executa(ctx, a) {
      const id = texto(a.id).trim()
      const p = await pedeProcesso<Processo>(ctx, { acao: 'parar', id }, () => {
        if (!ctx.processos) throw new Error('esse processo não existe')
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
