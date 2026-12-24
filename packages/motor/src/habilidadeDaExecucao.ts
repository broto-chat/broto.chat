import { filterSteps, HIDDEN, type RecordedStep, type Risk, type Run } from '@broto/tipos'
import type { Turno } from './historico'

export interface FerramentaDaHabilidade {
  grupo: string
  risco: (args: Record<string, unknown>) => Risk
  titulo: (args: Record<string, unknown>) => string
}

export interface HabilidadeDaExecucao {
  titulo: string
  instrucao: string
  passos: RecordedStep[]
  origem: { execucaoId: string; tokensEntrada: number; tokensSaida: number }
}

const FERRAMENTAS_DE_BASTIDOR = new Set([
  'buscar_ferramentas',
  'usar_habilidade',
  'salvar_habilidade',
  'memorizar',
  'buscar_memoria',
])
const GRUPOS_SENSIVEIS = new Set(['cofre', 'comandos'])
const NOMES_SENSIVEIS = /^(cofre_|rodar_comando$)/
export const MAX_PASSOS_HABILIDADE = 50
export const MAX_TITULO_PASSO = 80
const ARGS_DE_TEXTO_LIVRE = ['texto', 'conteudo', 'corpo', 'mensagem', 'segredo', 'senha', 'valor']
const CORTE_ANTES_DO_EMAIL = 300
export const TITULO_SEM_TEXTO = 'Type a text (the text is not stored)'
const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu

export function mascaraEmail(s: string): string {
  return s.replace(EMAIL, '[e-mail]')
}

export function limpaTitulo(s: string, max = MAX_TITULO_PASSO): string {
  const t = mascaraEmail(
    s
      .slice(0, CORTE_ANTES_DO_EMAIL)
      .replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  )
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t
}

function semTextoDigitado(titulo: string, args: Record<string, unknown>): string {
  for (const k of ARGS_DE_TEXTO_LIVRE) {
    const v = args[k]
    if (typeof v !== 'string' || !v.trim()) continue
    const amostra = v.trim().slice(0, 12)
    if (titulo.includes(amostra)) return TITULO_SEM_TEXTO
  }
  return titulo
}

export class ErroHabilidade extends Error {}

export function habilidadeDaExecucao(
  e: Pick<Run, 'id' | 'estado' | 'titulo' | 'pedido' | 'tokensEntrada' | 'tokensSaida'>,
  historico: Turno[],
  acha: (nome: string) => FerramentaDaHabilidade | undefined,
  idsDasChamadasAprovadas: ReadonlySet<string> = new Set(),
): HabilidadeDaExecucao {
  if (e.estado !== 'ready') throw new ErroHabilidade('Only a successfully completed run becomes a skill.')
  const erros = new Set<string>()
  for (const t of historico)
    if (t.papel === 'ferramenta') for (const r of t.resultados) if (r.erro) erros.add(r.chamadaId)
  const feitos = new Set<string>()
  for (const t of historico)
    if (t.papel === 'ferramenta') for (const r of t.resultados) if (!r.erro) feitos.add(r.chamadaId)

  const brutos: { alvo: string; valor: string; sensivel: boolean }[] = []
  for (const t of historico) {
    if (t.papel !== 'assistente') continue
    for (const c of t.chamadas) {
      if (FERRAMENTAS_DE_BASTIDOR.has(c.nome) || erros.has(c.id) || !feitos.has(c.id)) continue
      const f = acha(c.nome)
      let titulo = ''
      let risco: Risk = 'high'
      let tituloOriginalTemSegredo = false
      if (f) {
        try {
          const original = f.titulo(c.argumentos).slice(0, CORTE_ANTES_DO_EMAIL)
          tituloOriginalTemSegredo = Boolean(
            filterSteps([{ tipo: 'digitar', alvo: c.nome, valor: original }])[0]?.sensivel,
          )
          titulo = limpaTitulo(semTextoDigitado(original, c.argumentos))
          risco = f.risco(c.argumentos)
        } catch {
          titulo = ''
          risco = 'high'
        }
      }
      const sensivel =
        !f ||
        tituloOriginalTemSegredo ||
        risco === 'high' ||
        idsDasChamadasAprovadas.has(c.id) ||
        GRUPOS_SENSIVEIS.has(f.grupo) ||
        NOMES_SENSIVEIS.test(c.nome)
      brutos.push({ alvo: c.nome, valor: titulo, sensivel })
    }
  }
  if (!brutos.length) throw new ErroHabilidade('This run has no steps to become a skill.')
  if (brutos.length > MAX_PASSOS_HABILIDADE)
    throw new ErroHabilidade(`Too many steps (${brutos.length}); the maximum is ${MAX_PASSOS_HABILIDADE}.`)

  const filtrados = filterSteps(brutos.map((b) => ({ tipo: 'digitar', alvo: b.alvo, valor: b.valor })))
  const passos: RecordedStep[] = filtrados.map((p, i) => {
    const sensivel = p.sensivel || Boolean(brutos[i]?.sensivel)
    return { ...p, valor: sensivel ? HIDDEN : p.valor, sensivel }
  })
  const [titulo] = filterSteps([
    { tipo: 'digitar', alvo: 'titulo', valor: limpaTitulo(e.titulo || e.pedido, 120) },
  ])
  return {
    titulo: limpaTitulo(titulo?.valor ?? HIDDEN, 120) || 'Untitled skill',
    instrucao: instrucaoDaExecucao(passos),
    passos,
    origem: { execucaoId: e.id, tokensEntrada: e.tokensEntrada, tokensSaida: e.tokensSaida },
  }
}

export function instrucaoDaExecucao(passos: RecordedStep[]): string {
  return passos
    .map((p) => {
      const v = p.valor && !p.sensivel ? `: ${p.valor}` : ''
      const aviso = p.sensivel ? ' (sensitive step: asks for an approval card)' : ''
      return `${p.ordem}. ${p.alvo}${v}${aviso}`
    })
    .join('\n')
}
