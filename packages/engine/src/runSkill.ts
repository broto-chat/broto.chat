import {
  filterSteps,
  HIDDEN,
  inLanguage,
  type RecordedStep,
  type Risk,
  type Run,
  type WorkspaceLanguage,
} from '@broto/types'
import { coreTranslator, type TCore } from './catalogs/core'
import type { Turn } from './history'

export interface SkillTool {
  grupo: string
  risco: (args: Record<string, unknown>) => Risk
  titulo: (args: Record<string, unknown>, t: TCore) => string
}

export interface RunSkill {
  titulo: string
  instrucao: string
  passos: RecordedStep[]
  origem: { execucaoId: string; tokensEntrada: number; tokensSaida: number }
}

const BACKSTAGE_TOOLS = new Set([
  'buscar_ferramentas',
  'usar_habilidade',
  'salvar_habilidade',
  'memorizar',
  'buscar_memoria',
])
const SENSITIVE_GROUPS = new Set(['cofre', 'comandos'])
const SENSITIVE_NAMES = /^(cofre_|rodar_comando$)/
export const MAX_SKILL_STEPS = 50
export const MAX_STEP_TITLE = 80
const FREE_TEXT_ARGS = ['texto', 'conteudo', 'corpo', 'mensagem', 'segredo', 'senha', 'valor']
const EMAIL_CUT_BEFORE = 300
export const TITLE_WITHOUT_TEXT = 'Type a text (the text is not stored)'
const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu

export function emailMask(s: string): string {
  return s.replace(EMAIL, '[e-mail]')
}

export function clearTitle(s: string, max = MAX_STEP_TITLE): string {
  const t = emailMask(
    s
      .slice(0, EMAIL_CUT_BEFORE)
      .replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  )
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t
}

function withoutTypedText(title: string, args: Record<string, unknown>): string {
  for (const k of FREE_TEXT_ARGS) {
    const v = args[k]
    if (typeof v !== 'string' || !v.trim()) continue
    const sample = v.trim().slice(0, 12)
    if (title.includes(sample)) return TITLE_WITHOUT_TEXT
  }
  return title
}

export class SkillError extends Error {}

export function runSkill(
  e: Pick<Run, 'id' | 'estado' | 'titulo' | 'pedido' | 'tokensEntrada' | 'tokensSaida'>,
  history: Turn[],
  find: (name: string) => SkillTool | undefined,
  approvedCallIds: ReadonlySet<string> = new Set(),
  language: WorkspaceLanguage = 'en',
): RunSkill {
  const tr = coreTranslator(language)
  if (e.estado !== 'ready') throw new SkillError('Only a successfully completed run becomes a skill.')
  const errors = new Set<string>()
  for (const t of history)
    if (t.papel === 'ferramenta') for (const r of t.resultados) if (r.erro) errors.add(r.chamadaId)
  const done = new Set<string>()
  for (const t of history)
    if (t.papel === 'ferramenta') for (const r of t.resultados) if (!r.erro) done.add(r.chamadaId)

  const raw: { alvo: string; valor: string; sensivel: boolean }[] = []
  for (const t of history) {
    if (t.papel !== 'assistente') continue
    for (const c of t.chamadas) {
      if (BACKSTAGE_TOOLS.has(c.nome) || errors.has(c.id) || !done.has(c.id)) continue
      const f = find(c.nome)
      let title = ''
      let risk: Risk = 'high'
      let originalTitleHasSecret = false
      if (f) {
        try {
          const original = inLanguage(language, () => f.titulo(c.argumentos, tr.t)).slice(0, EMAIL_CUT_BEFORE)
          originalTitleHasSecret = Boolean(
            filterSteps([{ tipo: 'digitar', alvo: c.nome, valor: original }])[0]?.sensivel,
          )
          title = clearTitle(withoutTypedText(original, c.argumentos))
          risk = f.risco(c.argumentos)
        } catch {
          title = ''
          risk = 'high'
        }
      }
      const sensitive =
        !f ||
        originalTitleHasSecret ||
        risk === 'high' ||
        approvedCallIds.has(c.id) ||
        SENSITIVE_GROUPS.has(f.grupo) ||
        SENSITIVE_NAMES.test(c.nome)
      raw.push({ alvo: c.nome, valor: title, sensivel: sensitive })
    }
  }
  if (!raw.length) throw new SkillError('This run has no steps to become a skill.')
  if (raw.length > MAX_SKILL_STEPS)
    throw new SkillError(`Too many steps (${raw.length}); the maximum is ${MAX_SKILL_STEPS}.`)

  const filtered = filterSteps(raw.map((b) => ({ tipo: 'digitar', alvo: b.alvo, valor: b.valor })))
  const steps: RecordedStep[] = filtered.map((p, i) => {
    const sensitive = p.sensivel || Boolean(raw[i]?.sensivel)
    return { ...p, valor: sensitive ? HIDDEN : p.valor, sensivel: sensitive }
  })
  const [title] = filterSteps([
    { tipo: 'digitar', alvo: 'titulo', valor: clearTitle(e.titulo || e.pedido, 120) },
  ])
  return {
    titulo: clearTitle(title?.valor ?? HIDDEN, 120) || 'Untitled skill',
    instrucao: runInstruction(steps),
    passos: steps,
    origem: { execucaoId: e.id, tokensEntrada: e.tokensEntrada, tokensSaida: e.tokensSaida },
  }
}

export function runInstruction(steps: RecordedStep[]): string {
  return steps
    .map((p) => {
      const v = p.valor && !p.sensivel ? `: ${p.valor}` : ''
      const notice = p.sensivel ? ' (sensitive step: asks for an approval card)' : ''
      return `${p.ordem}. ${p.alvo}${v}${notice}`
    })
    .join('\n')
}
