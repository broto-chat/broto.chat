import { type Execucao, filtraPassos, OCULTO, type PassoGravado, type Risco } from '@broto/tipos'
import type { Turno } from './historico'

export interface FerramentaDaHabilidade {
  grupo: string
  risco: (args: Record<string, unknown>) => Risco
  titulo: (args: Record<string, unknown>) => string
}

export interface HabilidadeDaExecucao {
  titulo: string
  instrucao: string
  passos: PassoGravado[]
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
export const TITULO_SEM_TEXTO = 'Digitar um texto (o texto não é guardado)'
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
  e: Pick<Execucao, 'id' | 'estado' | 'titulo' | 'pedido' | 'tokensEntrada' | 'tokensSaida'>,
  historico: Turno[],
  acha: (nome: string) => FerramentaDaHabilidade | undefined,
  idsDasChamadasAprovadas: ReadonlySet<string> = new Set(),
): HabilidadeDaExecucao {
  if (e.estado !== 'pronta')
    throw new ErroHabilidade('Só uma execução concluída com sucesso vira habilidade.')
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
      let risco: Risco = 'alto'
      let tituloOriginalTemSegredo = false
      if (f) {
        try {
          const original = f.titulo(c.argumentos).slice(0, CORTE_ANTES_DO_EMAIL)
          tituloOriginalTemSegredo = Boolean(
            filtraPassos([{ tipo: 'digitar', alvo: c.nome, valor: original }])[0]?.sensivel,
          )
          titulo = limpaTitulo(semTextoDigitado(original, c.argumentos))
          risco = f.risco(c.argumentos)
        } catch {
          titulo = ''
          risco = 'alto'
        }
      }
      const sensivel =
        !f ||
        tituloOriginalTemSegredo ||
        risco === 'alto' ||
        idsDasChamadasAprovadas.has(c.id) ||
        GRUPOS_SENSIVEIS.has(f.grupo) ||
        NOMES_SENSIVEIS.test(c.nome)
      brutos.push({ alvo: c.nome, valor: titulo, sensivel })
    }
  }
  if (!brutos.length) throw new ErroHabilidade('Esta execução não tem passos para virar habilidade.')
  if (brutos.length > MAX_PASSOS_HABILIDADE)
    throw new ErroHabilidade(`Passos demais (${brutos.length}); o máximo é ${MAX_PASSOS_HABILIDADE}.`)

  const filtrados = filtraPassos(brutos.map((b) => ({ tipo: 'digitar', alvo: b.alvo, valor: b.valor })))
  const passos: PassoGravado[] = filtrados.map((p, i) => {
    const sensivel = p.sensivel || Boolean(brutos[i]?.sensivel)
    return { ...p, valor: sensivel ? OCULTO : p.valor, sensivel }
  })
  const [titulo] = filtraPassos([
    { tipo: 'digitar', alvo: 'titulo', valor: limpaTitulo(e.titulo || e.pedido, 120) },
  ])
  return {
    titulo: limpaTitulo(titulo?.valor ?? OCULTO, 120) || 'Habilidade sem título',
    instrucao: instrucaoDaExecucao(passos),
    passos,
    origem: { execucaoId: e.id, tokensEntrada: e.tokensEntrada, tokensSaida: e.tokensSaida },
  }
}

export function instrucaoDaExecucao(passos: PassoGravado[]): string {
  return passos
    .map((p) => {
      const v = p.valor && !p.sensivel ? `: ${p.valor}` : ''
      const aviso = p.sensivel ? ' (passo sensível: pede cartão de aprovação)' : ''
      return `${p.ordem}. ${p.alvo}${v}${aviso}`
    })
    .join('\n')
}
