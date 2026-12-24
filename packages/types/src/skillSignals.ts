export type SkillSignal = 'download_and_run' | 'install' | 'network' | 'secrets'

const PATTERNS: [SkillSignal, RegExp][] = [
  [
    'download_and_run',
    /\b(curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)\b[^\n]*(\|\s*(\w+\s+)?((ba|z|da)?sh|python3?|node|iex)\b|\s(-o|-O|--output|--remote-name|-outfile)\b)|\b(ba|z)?sh\s+(-c\s+)?["']?(\$\(|<\()\s*(curl|wget)|\bchmod\s+(\+x|[0-7]*7[0-7]{2})\b/i,
  ],
  [
    'install',
    /\b(npm|pnpm|yarn|bun)\s+(i|install|add|dlx|x)\b|\b(npx|bunx|uvx)\s|\b(pip3?|pipx|uv|brew|apt|apt-get|apk|dnf|cargo|gem|go)\s+(pip\s+)?(install|add)\b|\bgit\s+clone\b/i,
  ],
  ['network', /\b(https?|ftp|wss?):\/\/[^\s)"'`>]+/i],
  ['secrets', /\b(vault|cofre|password|senha|token|api[ _-]?key|secret|credential|cookie)s?\b|\bcofre_/i],
]

export function skillSignals(texts: string[]): SkillSignal[] {
  const joined = texts.join('\n').replace(/\\\r?\n\s*/g, ' ')
  return PATTERNS.filter(([, pattern]) => pattern.test(joined)).map(([signal]) => signal)
}
