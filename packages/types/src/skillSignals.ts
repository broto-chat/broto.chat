export type SkillSignal = 'download_and_run' | 'install' | 'network' | 'secrets'

const DOWNLOAD_COMMAND = /\b(curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)\b/i
const RUNS_OR_SAVES =
  /\|\s*(\w+\s+)?((ba|z|da)?sh|python3?|node|iex)\b|\s(-o|-O|--output|--remote-name|-outfile)\b/i
const RUNS_WHAT_IT_FETCHES =
  /\b(ba|z)?sh\s+(-c\s+)?["']?(\$\(|<\()\s*(curl|wget)|\bchmod\s+(\+x|[0-7]*7[0-7]{2})\b/i

/** Looks only after the first download command of each line, so a hostile long line stays linear. */
function downloadsAndRuns(text: string) {
  return text.split('\n').some((line) => {
    const command = DOWNLOAD_COMMAND.exec(line)
    return command !== null && RUNS_OR_SAVES.test(line.slice(command.index + command[0].length))
  })
}

const PATTERNS: [SkillSignal, (text: string) => boolean][] = [
  ['download_and_run', (t) => RUNS_WHAT_IT_FETCHES.test(t) || downloadsAndRuns(t)],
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
    (t) => /\b(vault|cofre|password|senha|token|api[ _-]?key|secret|credential|cookie)s?\b|\bcofre_/i.test(t),
  ],
]

export function skillSignals(texts: string[]): SkillSignal[] {
  const joined = texts.join('\n').replace(/\\\r?\n\s*/g, ' ')
  return PATTERNS.filter(([, asks]) => asks(joined)).map(([signal]) => signal)
}
