import type { Banco } from '@broto/db'
import type { Id, ProvaTarefa } from '@broto/tipos'
import { aspas } from '@broto/tipos/contrato'
import { type PrParaVerificar, voltaAoAutor } from './acionaVerificador'
import { anotaAutor, autoresDoPr, consultaVeredito } from './autoriaPr'
import { type Rodar, repositorioDoRemoto, verificacoes, verificaProjeto } from './contratoProjeto'
import type { Contexto, Ferramenta } from './ferramentas/comum'
import { lerRemoto } from './remotoGithub'

export const NIVEL_COM_VERIFICADOR = 2
export const PROVA_DO_VERIFICADOR = 'Verificação independente do PR'
export const PROVA_DO_CONTRATO = 'O contrato do projeto passou'
export const PROVAS_DO_BROTO = new Set([PROVA_DO_CONTRATO, PROVA_DO_VERIFICADOR])

export interface DepsVerificarPr {
  rodaNoAgente: (ctx: Contexto, comando: string, op?: { segundos?: number }) => ReturnType<Rodar>
  guardaProva: (ctx: Contexto, prova: Omit<ProvaTarefa, 'id' | 'em'>) => unknown
}

const texto = (v: unknown) => (typeof v === 'string' ? v : '')
const str = (description: string) => ({ type: 'string', description })
const obj = (props: Record<string, unknown>, obrigatorios: string[] = []) => ({
  type: 'object',
  properties: props,
  required: obrigatorios,
})

export function naoConferido(
  agenteId: string,
  raiz: string,
  repositorio: string,
  pr: { sha: string; patchId: string | null },
): string | null {
  if (verificacoes.passouNoCommit(agenteId, raiz, pr.sha)) return null
  if (pr.patchId && verificacoes.passouNoPatch(agenteId, repositorio, pr.patchId)) return null
  return `O PR não foi juntado: o broto não viu o verificar_projeto passar no que o GitHub tem no PR. Ele não passou no commit que o GitHub tem no PR (${pr.sha.slice(0, 7)}) nem num commit com o mesmo conteúdo. Faça push, rode verificar_projeto na pasta e tente de novo.`
}

export interface PedidoDeJuntar {
  db: Banco
  workspaceId: Id
  repositorio: string
  ramo: string
  nivel: number
  agente: string
  chamar: string
  pr: { patchId: string | null; ramo: string; numero: number }
}

export interface FaltaVeredito {
  texto: string
  motivo: string
  aciona: PrParaVerificar | null
}

const so = (texto: string): FaltaVeredito => ({ texto, motivo: texto, aciona: null })

export function faltaVeredito({
  db,
  workspaceId,
  repositorio,
  ramo,
  nivel,
  agente,
  chamar,
  pr,
}: PedidoDeJuntar): FaltaVeredito | null {
  if (nivel < NIVEL_COM_VERIFICADOR) return null
  const pedir = `Peça a um colega que não escreveu este código: ele prepara uma cópia do ramo do PR (preparar_copia com base origin/${pr.ramo || ramo || '<ramo do PR>'}) e roda verificar_pr com o número ${pr.numero}. O veredito vale para este conteúdo: rebase limpo mantém, mudança no conteúdo pede outro.`
  if (!pr.patchId)
    return so(
      `O PR não foi juntado: o broto não conseguiu ler o diff do PR no GitHub para conferir o veredito do verificador. ${chamar}`,
    )
  anotaAutor(db, 'pediu_juntar', {
    workspaceId,
    repositorio,
    agenteId: agente,
    ramo: pr.ramo || ramo,
    patchId: pr.patchId,
    numero: pr.numero,
  })
  const autores = autoresDoPr(db, repositorio, [pr.ramo, ramo], pr.patchId)
  autores.add(agente)
  const c = consultaVeredito(db, workspaceId, repositorio, pr.patchId, autores)
  if (c.ok) return null
  if (c.falta === 'reprovado')
    return so(
      `O PR não foi juntado: ${c.veredito?.verificador ?? 'o verificador'} reprovou este conteúdo: ${c.veredito?.motivo ?? ''}. Corrija a causa e peça outra verificação. ${chamar}`,
    )
  const motivo =
    c.falta === 'autor'
      ? `O PR não foi juntado: o único veredito deste conteúdo é de quem escreveu o PR (${c.veredito?.verificador ?? 'um autor'}). No nível ${nivel}, quem verifica não pode ser o autor.`
      : `O PR não foi juntado: no nível ${nivel}, outro agente precisa verificar o PR antes de juntar.`
  return {
    texto: `${motivo} ${pedir}`,
    motivo,
    aciona: { repositorio, numero: pr.numero, ramo: pr.ramo || ramo, patchId: pr.patchId, autores },
  }
}

export function ferramentaVerificarPr(d: DepsVerificarPr): Ferramenta {
  return {
    nome: 'verificar_pr',
    grupo: 'comandos',
    nivel: 'escrever',
    descricao:
      'Verifica o PR de outro agente como verificador independente: roda o contrato e os portões de novo numa cópia do ramo do PR (preparar_copia com base origin/<ramo do PR>) e registra o seu veredito com o motivo. ' +
      'Leia o diff inteiro (git diff origin/<principal>...HEAD) antes da descrição do PR e desconfie dela: CI verde e aprovação de bot não são veredito. ' +
      'Prove o comportamento (rode o teste, abra a tela) e diga o que viu. Não mexa no código: quem preparou o ramo, abriu o PR ou conferiu como autor não pode verificar. ' +
      'O veredito vale para aquele conteúdo: rebase limpo mantém, mudança no conteúdo pede outra verificação. Nos níveis 2 e 3, o PR só junta com um veredito que aprova.',
    parametros: obj(
      {
        pasta: str('a cópia do ramo do PR, na ponta que o GitHub tem'),
        numero: { type: 'number', description: 'o número do PR' },
        veredito: { type: 'string', enum: ['aprova', 'reprova'], description: 'o seu veredito' },
        motivo: str('por que aprova ou reprova, em poucas linhas'),
        auditoria: str('o que o diff faz de fato, arquivo por arquivo, e onde difere da descrição do PR'),
        prova: str('o que você rodou para provar o comportamento e o que viu'),
      },
      ['pasta', 'numero', 'veredito', 'motivo', 'auditoria', 'prova'],
    ),
    risco: () => 'alto',
    titulo: (a) => `Verificar o PR ${texto(String(a.numero ?? '')).slice(0, 10)}`,
    deFora: () => 'saída de comando',
    async executa(ctx, a) {
      const pasta = texto(a.pasta) || '.'
      const numero = Number(a.numero)
      if (!Number.isInteger(numero) || numero <= 0) throw new Error('diga o número do PR')
      if (a.veredito !== 'aprova' && a.veredito !== 'reprova') throw new Error('veredito: aprova ou reprova')
      const motivo = texto(a.motivo).trim()
      const auditoria = texto(a.auditoria).trim()
      const prova = texto(a.prova).trim()
      if (!motivo || !auditoria || !prova)
        throw new Error('o veredito pede motivo, auditoria do diff e a prova do comportamento')
      const onde = await d.rodaNoAgente(
        ctx,
        `cd ${aspas(pasta)} && git rev-parse HEAD && (git remote get-url origin 2>/dev/null || echo) && git status --porcelain`,
      )
      if (onde.codigo !== 0) throw new Error(`${pasta} não é um repositório git`)
      const [sha = '', url = '', ...sujos] = onde.saida.split('\n').map((l) => l.trim())
      const repositorio = repositorioDoRemoto(url)
      if (!repositorio)
        return 'Não verifiquei: o remoto da cópia não é um repositório do GitHub que o broto consiga conferir.'
      const token = await ctx.credencialGit?.().catch(() => null)
      if (!token) return 'Não verifiquei: sem o GitHub ligado ao time, o broto não lê o PR.'
      const remoto = await lerRemoto({ repositorio, token, numero, ...(ctx.rede ? { rede: ctx.rede } : {}) })
      if (!remoto.ok) return `Não verifiquei: ${remoto.motivo}.`
      const { pr } = remoto
      if (pr.sha !== sha)
        return `Não verifiquei: a cópia está em ${sha.slice(0, 7)} e o PR no GitHub está em ${pr.sha.slice(0, 7)}. Atualize a cópia (git fetch origin e git checkout --detach ${pr.sha}) e rode de novo.`
      if (sujos.some(Boolean))
        return 'Não verifiquei: a cópia tem mudança sem commit. Quem verifica não mexe no código; descarte a mudança ou prepare outra cópia.'
      if (!pr.patchId) return 'Não verifiquei: o broto não conseguiu ler o diff do PR no GitHub.'
      if (autoresDoPr(ctx.db, repositorio, [pr.ramo], pr.patchId).has(ctx.agente.id))
        return `Você não pode verificar o PR ${numero}: o broto viu você escrever este conteúdo (preparou o ramo, abriu o PR ou conferiu como autor). Quem verifica é outro agente: chame um colega que não mexeu neste código.`
      const v = await verificaProjeto(
        (c, segundos) => d.rodaNoAgente(ctx, c, segundos ? { segundos } : {}),
        pasta,
        true,
      )
      const falhos = v.portoes.filter((p) => !p.ok).map((p) => p.nome)
      const aprovado = a.veredito === 'aprova' && v.ok
      const motivoFinal =
        a.veredito === 'aprova' && !v.ok
          ? `o contrato não passou${falhos.length ? ` (${falhos.join(', ')})` : ''}. ${motivo}`
          : motivo
      ctx.db.anotaVereditoPr({
        workspaceId: ctx.agente.workspaceId,
        repositorio,
        numero,
        ramo: pr.ramo,
        patchId: pr.patchId,
        sha,
        verificadorId: ctx.agente.id,
        verificador: ctx.agente.nome,
        aprovado,
        motivo: motivoFinal.slice(0, 2000),
        auditoria: auditoria.slice(0, 8000),
        prova: prova.slice(0, 8000),
      })
      voltaAoAutor(ctx, {
        repositorio,
        patchId: pr.patchId,
        numero,
        aprovado,
        motivo: motivoFinal.slice(0, 500),
      })
      ctx.db.registra({
        workspaceId: ctx.agente.workspaceId,
        tipo: 'contrato.verificado',
        atorTipo: 'agente',
        atorId: ctx.agente.id,
        resumo: `${ctx.agente.nome} verificou o PR ${numero} de ${repositorio}: ${aprovado ? 'aprovou' : 'reprovou'}`,
        dados: {
          execucaoId: ctx.execucao.id,
          repositorio,
          ramo: pr.ramo,
          sha,
          patchId: pr.patchId,
          numero,
          papel: 'verificador',
          verificadorId: ctx.agente.id,
          verificador: ctx.agente.nome,
          veredito: aprovado ? 'aprova' : 'reprova',
          motivo: motivoFinal.slice(0, 500),
          ok: v.ok,
          regras: v.piorou.length,
          ...(v.contrato ? { regrasNoContrato: v.contrato.regras.length } : {}),
          portoesFalhos: falhos,
        },
      })
      if (ctx.execucao.tarefaId && ctx.db.tarefa(ctx.execucao.tarefaId))
        d.guardaProva(ctx, {
          tipo: 'saida',
          titulo: PROVA_DO_VERIFICADOR,
          texto:
            `PR ${numero} · ${sha.slice(0, 7)} · ${aprovado ? 'aprova' : 'reprova'}\n${motivoFinal}\n\nO que o diff faz:\n${auditoria}\n\nProva:\n${prova}`.slice(
              0,
              8000,
            ),
        })
      if (!aprovado)
        return [
          `Veredito registrado: o PR ${numero} está reprovado (${motivoFinal}).`,
          ...v.errosDoContrato.map((e) => `broto.json: ${e}`),
          ...(v.relatorioRegras && !v.ok ? [`Regras quebradas:\n${v.relatorioRegras}`] : []),
          ...v.portoes.filter((p) => !p.ok).map((p) => `Portão ${p.nome} falhou:\n${p.saida}`),
          'Conte ao autor o que corrigir; depois de mudar, o PR pede outra verificação.',
        ].join('\n')
      return `Veredito registrado: você aprovou o PR ${numero} (${pr.sha.slice(0, 7)}). Vale para este conteúdo: rebase limpo mantém, mudança no conteúdo pede outra verificação.`
    },
  }
}
