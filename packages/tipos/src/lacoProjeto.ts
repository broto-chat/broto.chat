import { type ContratoProjeto, type NivelConfianca, NOMES_DOS_NIVEIS, PRONTIDAO, prontidao } from './contrato'

export const SEMANAS_DO_LACO = 8
const SEMANA_MS = 7 * 86_400_000
const TRINTA_DIAS_MS = 30 * 86_400_000

export interface CommitDoLaco {
  em: number
  titulo: string
}

export interface SemanaDoLaco {
  inicio: number
  entregas: number
  reversoes: number
}

export interface LacoDoProjeto {
  repositorio: string
  principal: string
  temContrato: boolean
  nivel: NivelConfianca
  nomeDoNivel: string
  portoes: number
  regras: number
  semanas: SemanaDoLaco[]
  entregas: number
  reversoes: number
  verificacoes: { feitas: number; passaram: number }
  podeJuntar: boolean
  falta: string[]
  proximoPasso: string
  lidoEm: number
}

export type RespostaLaco = { ok: true; laco: LacoDoProjeto } | { ok: false; motivo: string }

export const ehReversao = (titulo: string) => /^Revert\b|^reverte?\b/i.test(titulo.trim())

export interface DadosLaco {
  repositorio: string
  principal: string
  contrato: ContratoProjeto | null
  commits: CommitDoLaco[]
  verificacoes: boolean[]
  agora: number
}

function proximoPassoDe(d: DadosLaco, entregas: number, falta: string[], nivel: NivelConfianca) {
  if (!d.contrato)
    return 'Crie um broto.json com os portões do projeto: sem contrato, toda mudança depende só de quem revisa.'
  if (!d.contrato.portoes.length)
    return 'Ponha portões no contrato (testes, tipos, lint) antes de pensar em juntar sozinho.'
  if (!d.contrato.regras.length)
    return 'Quando corrigir a mesma coisa duas vezes, use "Virar regra do projeto" na mensagem: a correção vira checagem.'
  if (d.verificacoes.length < PRONTIDAO.minVerificacoes)
    return 'Peça aos agentes para rodar verificar_projeto antes de cada PR: é isso que prova o laço.'
  if (entregas < PRONTIDAO.minEntregas)
    return 'O laço ainda está se provando: falta volume de entregas no ramo principal.'
  if (falta.length)
    return nivel >= 2
      ? 'Enquanto faltar algo da lista, os PRs voltam para uma pessoa juntar.'
      : 'Resolva o que falta da lista antes de subir o nível de confiança.'
  if (nivel < 2)
    return 'O laço está provado. Se quiser, uma pessoa sobe confianca.nivel no broto.json do ramo principal.'
  return 'O laço está provado e o nível permite juntar sozinho. Continue acompanhando as reversões.'
}

export function montaLaco(d: DadosLaco): LacoDoProjeto {
  const fim = d.agora
  const semanas: SemanaDoLaco[] = Array.from({ length: SEMANAS_DO_LACO }, (_, i) => ({
    inicio: fim - (SEMANAS_DO_LACO - i) * SEMANA_MS,
    entregas: 0,
    reversoes: 0,
  }))
  let entregas = 0
  let reversoes = 0
  for (const c of d.commits) {
    const idade = fim - c.em
    if (idade < 0) continue
    const volta = ehReversao(c.titulo)
    if (idade <= TRINTA_DIAS_MS) {
      entregas++
      if (volta) reversoes++
    }
    const i = SEMANAS_DO_LACO - 1 - Math.floor(idade / SEMANA_MS)
    const s = semanas[i]
    if (!s) continue
    s.entregas++
    if (volta) s.reversoes++
  }
  const nivel = d.contrato?.confianca?.nivel ?? 0
  const r = d.contrato
    ? prontidao(
        Math.max(nivel, 2) as NivelConfianca,
        d.contrato,
        { entregas, reversoes, verificacoes: d.verificacoes },
        true,
      )
    : { pode: false, motivos: ['o repositório não tem broto.json no ramo principal'] }
  return {
    repositorio: d.repositorio,
    principal: d.principal,
    temContrato: !!d.contrato,
    nivel,
    nomeDoNivel: NOMES_DOS_NIVEIS[nivel],
    portoes: d.contrato?.portoes.length ?? 0,
    regras: d.contrato?.regras.length ?? 0,
    semanas,
    entregas,
    reversoes,
    verificacoes: { feitas: d.verificacoes.length, passaram: d.verificacoes.filter(Boolean).length },
    podeJuntar: r.pode && nivel >= 2,
    falta: r.motivos,
    proximoPasso: proximoPassoDe(d, entregas, r.motivos, nivel),
    lidoEm: d.agora,
  }
}
