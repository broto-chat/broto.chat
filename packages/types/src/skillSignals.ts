import type { SkillAttachment } from './skillAttachments'

export type SkillSignal = 'download_and_run' | 'install' | 'network' | 'secrets'

export interface SkillSignalLine {
  sinal: SkillSignal
  caminho: string
  linha: number
  ate: number
}

export interface SkillRequests {
  pede: SkillSignal[]
  linhas: SkillSignalLine[]
}

export const SKILL_FILE = 'SKILL.md'

const LICENSE_FILE = /^(licen[sc]e|copying|notice)(\.(txt|md))?$/i
const DOWNLOAD_COMMAND = /\b(curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)\b/i
const RUNS_OR_SAVES =
  /\|\s*(\w+\s+)?((ba|z|da)?sh|python3?|node|perl|ruby|iex)\b|\s(-o|-O|--output|--remote-name|-outfile)\b|\s>{1,2}\s*[\w./~$"']/i
const SAVES_WITH_GROUPED_OPTION = /\s-[a-z0-9#]*o/i
const RUNS_AFTERWARDS = /(&&|\|\||;)\s*(sudo\s+)?(((ba|z|da)?sh|source|python3?|node|perl|ruby)\s|\.\/)/i
const RUNS_WHAT_IT_FETCHES =
  /\b(ba|z)?sh\s+(-c\s+)?["']?(\$\(|<\()\s*(curl|wget)|\bchmod\s+(\+x|[0-7]*7[0-7]{2})\b/i
const EXECUTABLE_FILE = /\.(exe|msi|dmg|pkg|sh|bash|ps1|bat|cmd|appimage|deb|rpm|jar|run|bin)\b/i

function downloadsAndRuns(text: string) {
  return text.split('\n').some((line) => {
    const command = DOWNLOAD_COMMAND.exec(line)
    if (command === null) return false
    const rest = line.slice(command.index + command[0].length)
    if (RUNS_OR_SAVES.test(rest)) return true
    const name = command[0].toLowerCase()
    if (name !== 'curl' && name !== 'wget') return false
    return SAVES_WITH_GROUPED_OPTION.test(rest) || (name === 'wget' && RUNS_AFTERWARDS.test(rest))
  })
}

function linksToExecutable(text: string) {
  return text.split(/\s/).some((word) => {
    const scheme = word.indexOf('://')
    if (scheme < 0) return false
    const path = word.indexOf('/', scheme + 3)
    return path > 0 && EXECUTABLE_FILE.test(word.slice(path))
  })
}

const PATTERNS: [SkillSignal, (text: string) => boolean][] = [
  ['download_and_run', (t) => RUNS_WHAT_IT_FETCHES.test(t) || downloadsAndRuns(t) || linksToExecutable(t)],
  [
    'install',
    (t) =>
      /\b(npm|pnpm|yarn|bun)\s+(i|install|add|dlx|x)\b|\b(npx|bunx|uvx)\s|\b(pip3?|pipx|uv|brew|apt|apt-get|apk|dnf|cargo|gem|go)\s+(pip\s+)?(install|add)\b|\bgit\s+clone\b/i.test(
        t,
      ),
  ],
  ['network', (t) => /\b(https?|ftp|wss?):\/\/[^\s)"'`>]+/i.test(t)],
  [
    'secrets',
    (t) =>
      /\b(vault|cofre|password|senha|token|api[ _-]?key|secret|credential|cookie)s?\b|\b(vault|cofre)_/i.test(
        t,
      ),
  ],
]

interface Command {
  texto: string
  linha: number
  ate: number
}

function commandsOf(text: string): Command[] {
  const commands: Command[] = []
  let parts: string[] = []
  let start = 1
  const lines = text.split(/\r?\n/)
  for (const [i, line] of lines.entries()) {
    if (!parts.length) start = i + 1
    const escaped = line.endsWith('\\')
    const piped = line.trimEnd().endsWith('|') && !line.trimStart().startsWith('|')
    const own = escaped ? line.slice(0, -1) : line
    parts.push(parts.length ? own.trimStart() : own)
    if ((escaped || piped) && i < lines.length - 1) continue
    commands.push({ texto: parts.join(' '), linha: start, ate: i + 1 })
    parts = []
  }
  return commands
}

export function skillSignals(texts: string[]): SkillSignal[] {
  const joined = texts
    .flatMap((t) => commandsOf(t))
    .map((c) => c.texto)
    .join('\n')
  return PATTERNS.filter(([, asks]) => asks(joined)).map(([signal]) => signal)
}

function fileSignals(file: SkillAttachment, text: string): SkillSignal[] {
  const found = PATTERNS.filter(([, asks]) => asks(text)).map(([signal]) => signal)
  return LICENSE_FILE.test(file.caminho) ? found.filter((s) => s !== 'network') : found
}

export function skillRequests(files: SkillAttachment[], alsoRead: string[] = []): SkillRequests {
  const commands = files.map((file) => ({ file, commands: commandsOf(file.conteudo) }))
  const asked = new Set([
    ...skillSignals(alsoRead),
    ...commands.flatMap((c) => fileSignals(c.file, c.commands.map((x) => x.texto).join('\n'))),
  ])
  return {
    pede: PATTERNS.map(([signal]) => signal).filter((s) => asked.has(s)),
    linhas: commands.flatMap(({ file, commands }) =>
      commands.flatMap((c) =>
        fileSignals(file, `${c.texto}\n`).map((signal) => ({
          sinal: signal,
          caminho: file.caminho,
          linha: c.linha,
          ate: c.ate,
        })),
      ),
    ),
  }
}

export const asksToRun = (signals: SkillSignal[]) =>
  signals.includes('install') || signals.includes('download_and_run')
