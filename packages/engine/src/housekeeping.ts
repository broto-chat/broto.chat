import type { FindingType, Run, RunState, Task, WorkspaceLanguage } from '@broto/types'
import { coreTranslator } from './catalogs/core'

const HOUR = 60 * 60_000
const DAY = 24 * HOUR

export const HOUSEKEEP_EVERY_MS = 30 * 60_000
export const STOP_AFTER_MS = 6 * HOUR
export const FORGOTTEN_REVIEW_MS = 3 * DAY
export const PENDING_FORGOTTEN_MS = 14 * DAY
export const AGENT_DEADLINE_MS = DAY
export const COPY_WAIT_MS = DAY
export const COPY_DROP_MS = 7 * DAY
export const POSTPONEMENT_MS = 14 * DAY
export const SLACK_CONTINUE_MS = 3 * DAY
export const NUDGES_PER_ROUND = 2

const ALIVE: RunState[] = ['queued', 'running', 'waiting']

export const COPY_SCRIPT = [
  'for r in compartilhada/repos/*/ compartilhada/repos/*/*/; do [ -d "$r.git" ] && git -C "$r" worktree prune 2>/dev/null; done',
  '[ -d trabalhos ] || exit 0',
  'for d in trabalhos/*/; do',
  '  [ -d "$d" ] || continue',
  '  d=${d%/}',
  '  kb=$(du -sk "$d" 2>/dev/null | cut -f1)',
  '  if [ ! -e "$d/.git" ]; then printf "SOLTA\\t%s\\t%s\\n" "$d" "${kb:-0}"; continue; fi',
  '  sujos=$(git --no-optional-locks -C "$d" status --porcelain 2>/dev/null | wc -l | tr -d " ")',
  '  sempush=$(git -C "$d" rev-list --count HEAD --not --remotes 2>/dev/null || echo 1)',
  '  quando=$(git -C "$d" log -1 --format=%ct 2>/dev/null || echo 0)',
  '  ramo=$(git -C "$d" rev-parse --abbrev-ref HEAD 2>/dev/null)',
  '  printf "COPIA\\t%s\\t%s\\t%s\\t%s\\t%s\\t%s\\n" "$d" "${sujos:-1}" "${sempush:-1}" "${quando:-0}" "${kb:-0}" "$ramo"',
  'done',
].join('\n')

const COPY_FOLDER = /^trabalhos\/[A-Za-z0-9][A-Za-z0-9._-]*$/

export interface FolderCopy {
  pasta: string
  git: boolean
  sujos: number
  semPush: number
  commitEm: number
  kb: number
  ramo: string
}

const integer = (v: string | undefined, defaultValue: number) => {
  const n = Number.parseInt(v ?? '', 10)
  return Number.isFinite(n) && n >= 0 ? n : defaultValue
}

export function readCopies(output: string): FolderCopy[] {
  const copies: FolderCopy[] = []
  for (const line of output.split('\n')) {
    const [type, folder = '', ...rest] = line.trim().split('\t')
    if (!COPY_FOLDER.test(folder) || folder.includes('..')) continue
    if (type === 'SOLTA')
      copies.push({
        pasta: folder,
        git: false,
        sujos: 0,
        semPush: 0,
        commitEm: 0,
        kb: integer(rest[0], 0),
        ramo: '',
      })
    else if (type === 'COPIA')
      copies.push({
        pasta: folder,
        git: true,
        sujos: integer(rest[0], 1),
        semPush: integer(rest[1], 1),
        commitEm: integer(rest[2], 0) * 1000,
        kb: integer(rest[3], 0),
        ramo: rest[4] ?? '',
      })
  }
  return copies
}

export const copyPrefix = (folder: string) => folder.slice('trabalhos/'.length).split('-')[0] ?? ''

export type CopyDestination = 'manter' | 'remover' | 'guardar' | 'pendente'

export function copyDestination(
  c: FolderCopy,
  exec: Pick<Run, 'estado' | 'atualizadoEm'> | null,
  task: Pick<Task, 'estado' | 'arquivada'> | null,
  now: number,
): CopyDestination {
  if (exec && ALIVE.includes(exec.estado)) return 'manter'
  if (task && !task.arquivada && task.estado !== 'done') return 'manter'
  const stop = exec ? now - exec.atualizadoEm >= COPY_WAIT_MS : now - c.commitEm >= COPY_DROP_MS
  if (!stop) return 'manter'
  if (!c.git) return 'pendente'
  if (c.sujos === 0 && c.semPush === 0) return 'remover'
  return task ? 'guardar' : 'pendente'
}

export const commandRemove = (folder: string) =>
  `comum="$(git -C '${folder}' rev-parse --path-format=absolute --git-common-dir)" && git -C "$comum/.." worktree remove "$PWD/${folder}" && git -C "$comum/.." worktree prune`

export const commandSaveAndRemove = (folder: string) =>
  `git -C '${folder}' add -A && { git -C '${folder}' diff --cached --quiet || git -C '${folder}' -c user.name=broto -c user.email=zeladoria@broto.chat commit -q --no-verify -m 'wip: saved by housekeeping'; } && ${commandRemove(folder).replace('worktree remove', 'worktree remove --force')}`

export interface TaskWithProblem {
  tipo: Extract<FindingType, 'stalled_task' | 'forgotten_task'>
  motivo: string
}

const time = (ms: number, language: WorkspaceLanguage) => {
  const { plural } = coreTranslator(language)
  const h = Math.round(ms / HOUR)
  if (h < 48) return plural('housekeeping.time.hours', h)
  return plural('housekeeping.time.days', Math.round(ms / DAY))
}

export function taskProblem(
  t: Pick<Task, 'estado' | 'arquivada' | 'agenteId' | 'atualizadoEm' | 'progresso' | 'plano'>,
  runs: Pick<Run, 'estado' | 'atualizadoEm' | 'erro'>[],
  now: number,
  language: WorkspaceLanguage = 'en',
): TaskWithProblem | null {
  const { t: text, plural } = coreTranslator(language)
  if (t.arquivada || t.estado === 'done') return null
  if (runs.some((e) => ALIVE.includes(e.estado))) return null
  const lastOne = runs[0]
  const touched = Math.max(t.atualizadoEm, lastOne?.atualizadoEm ?? 0)
  const stop = now - touched
  if (t.estado === 'review')
    return stop >= FORGOTTEN_REVIEW_MS
      ? { tipo: 'forgotten_task', motivo: text('housekeeping.task.review', { time: time(stop, language) }) }
      : null
  if (!t.agenteId) return null
  if (t.estado === 'todo')
    return stop >= PENDING_FORGOTTEN_MS
      ? { tipo: 'forgotten_task', motivo: text('housekeeping.task.pending', { time: time(stop, language) }) }
      : null
  if (stop < STOP_AFTER_MS) return null
  const open = t.plano.filter((i) => !i.feito).length
  const because = !lastOne
    ? text('housekeeping.task.noRun')
    : lastOne.estado === 'failed'
      ? `${text('housekeeping.task.failed')}${lastOne.erro ? ` (${lastOne.erro.slice(0, 120)})` : ''}`
      : lastOne.estado === 'stopped'
        ? text('housekeeping.task.stopped')
        : text('housekeeping.task.ended')
  return {
    tipo: 'stalled_task',
    motivo: `${text('housekeeping.task.stalled', { time: time(stop, language), because })}${
      open ? `, ${plural('housekeeping.task.openItems', open)}` : ''
    }`,
  }
}

export function taskNote(t: Pick<Task, 'numero' | 'titulo' | 'progresso'>, reason: string) {
  const last = t.progresso.at(-1)?.texto
  return [
    `The housekeeper saw that task #${t.numero} (${t.titulo}) ${reason}.`,
    last ? `The last journal entry was: ${last.slice(0, 400)}` : '',
    'Resume and finish. If it no longer makes sense (it was replaced, changed course or depends on someone), say why in a task comment and move it to review.',
    'If nothing changes in a day, the question goes to a person to decide.',
  ]
    .filter(Boolean)
    .join('\n')
}

export function copyNote(c: Pick<FolderCopy, 'pasta' | 'sujos' | 'semPush' | 'git' | 'ramo'>) {
  const oThat = !c.git
    ? 'is a loose folder (no longer a git copy)'
    : [
        c.sujos ? `${c.sujos} file(s) without commit` : '',
        c.semPush ? `${c.semPush} commit(s) without push` : '',
      ]
        .filter(Boolean)
        .join(' and ')
  return [
    `The housekeeper found the copy ${c.pasta}${c.ramo ? ` (branch ${c.ramo})` : ''} of a job that already ended, which ${oThat}.`,
    'If the work is worth keeping, commit and push (or open the PR) and then remove with remover_copia. If not, remove with remover_copia and forcar.',
    'If nothing changes in a day, the question goes to a person to decide.',
  ].join('\n')
}

export function requestOnHousekeeper(
  findingId: string,
  question: string,
  options: readonly { texto: string }[],
) {
  return [
    `Housekeeping finding ${findingId}.`,
    `Use perguntar once, with the question: "${question}", the options ${JSON.stringify(options.map((o) => o.texto))} and another one set to false.`,
    `When the person answers, call decidir_zeladoria with finding "${findingId}". Do not decide for them and do not change the option texts.`,
  ].join('\n')
}

export const MEASURE_EVERY_MS = 6 * HOUR
export const ARCHIVED_AGO_MS = 30 * DAY
export const DISK_NOTICE_MS = DAY
export const BRAIN_NOTICE_MS = 7 * DAY
export const KEEP_FOLDER_MS = 90 * DAY

export const SPACE_SCRIPT = [
  'kb() { du -sk "$@" 2>/dev/null | awk \'{s+=$1} END {print s+0}\'; }',
  't=$(kb trabalhos)',
  'p=$(kb .)',
  'c=$( [ -e compartilhada ] && du -skL compartilhada 2>/dev/null | cut -f1 )',
  'd=$(df -Pk . 2>/dev/null | awk \'NR==2 {print $4 "\\t" $2}\')',
  'printf "ESPACO\\t%s\\t%s\\t%s\\t%s\\n" "${t:-0}" "${p:-0}" "${c:-0}" "${d:-0\t0}"',
].join('\n')

export interface Space {
  trabalhosKb: number
  pastaKb: number
  compartilhadaKb: number
  livreKb: number
  totalKb: number
}

export function readSpace(output: string): Space | null {
  const line = output.split('\n').find((l) => l.startsWith('ESPACO\t'))
  if (!line) return null
  const [, t, p, c, free, total] = line.trim().split('\t')
  return {
    trabalhosKb: integer(t, 0),
    pastaKb: integer(p, 0),
    compartilhadaKb: integer(c, 0),
    livreKb: integer(free, 0),
    totalKb: integer(total, 0),
  }
}

export const COMMAND_DELETE_FOLDER = 'find . -mindepth 1 -maxdepth 1 ! -name compartilhada -exec rm -rf {} +'

export const TIDY_EVERY_MS = DAY
export const RESOLVED_FORGET_MS = 90 * DAY

export const SCRIPT_TIDY = [
  'for r in compartilhada/repos/*/ compartilhada/repos/*/*/; do',
  '  [ -d "$r.git" ] || continue',
  '  r=${r%/}',
  '  vivo=$(find "$r/.git" -maxdepth 1 \\( -name FETCH_HEAD -o -name HEAD -o -name index \\) -mtime -30 2>/dev/null | head -1)',
  '  git -C "$r" worktree prune 2>/dev/null',
  '  base=$(git -C "$r" symbolic-ref -q --short refs/remotes/origin/HEAD || echo origin/main)',
  '  atual=$(git -C "$r" symbolic-ref -q --short HEAD)',
  '  usados=$(git -C "$r" worktree list --porcelain | sed -n "s#^branch refs/heads/##p")',
  '  for b in $(git -C "$r" for-each-ref --format="%(refname:short)" refs/heads); do',
  '    [ "$b" = "$atual" ] && continue',
  '    printf "%s\n" "$usados" | grep -qxF "$b" && continue',
  '    git -C "$r" merge-base --is-ancestor "$b" "$base" 2>/dev/null && git -C "$r" branch -q -D "$b" && printf "RAMO\t%s\t%s\n" "$r" "$b"',
  '  done',
  '  copias=$(git -C "$r" worktree list --porcelain | grep -c "^worktree ")',
  '  sempush=$(git -C "$r" rev-list --count --branches --not --remotes 2>/dev/null || echo 1)',
  '  sujos=$(git --no-optional-locks -C "$r" status --porcelain 2>/dev/null | wc -l | tr -d " ")',
  '  if [ "$copias" = 1 ] && [ "$sempush" = 0 ] && [ "$sujos" = 0 ] && [ -z "$vivo" ]; then',
  '    kb=$(du -sk "$r" 2>/dev/null | cut -f1)',
  '    rm -rf "$r" && printf "CLONE\t%s\t%s\n" "$r" "${kb:-0}" && continue',
  '  fi',
  '  git -C "$r" gc --auto -q 2>/dev/null',
  'done',
  'exit 0',
].join('\n')

export interface Tidying {
  ramos: string[]
  clones: { pasta: string; kb: number }[]
}

export function readTidying(output: string): Tidying {
  const a: Tidying = { ramos: [], clones: [] }
  for (const line of output.split('\n')) {
    const [type, folder = '', extra = ''] = line.trim().split('\t')
    if (!folder.startsWith('compartilhada/repos/') || folder.includes('..')) continue
    if (type === 'RAMO' && extra) a.ramos.push(`${folder.slice('compartilhada/repos/'.length)}:${extra}`)
    if (type === 'CLONE') a.clones.push({ pasta: folder, kb: integer(extra, 0) })
  }
  return a
}
