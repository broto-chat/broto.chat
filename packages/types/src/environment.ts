const OF_UNIX = [
  'PATH',
  'HOME',
  'USER',
  'LOGNAME',
  'SHELL',
  'LANG',
  'LANGUAGE',
  'TERM',
  'TZ',
  'TMPDIR',
  'PWD',
  'DISPLAY',
  'XAUTHORITY',
  'XDG_RUNTIME_DIR',
  'XDG_SESSION_TYPE',
]

const OF_WINDOWS = [
  'SYSTEMROOT',
  'WINDIR',
  'COMSPEC',
  'PATHEXT',
  'TEMP',
  'TMP',
  'USERPROFILE',
  'APPDATA',
  'LOCALAPPDATA',
  'PROGRAMFILES',
  'PROGRAMFILES(X86)',
  'PROGRAMDATA',
  'HOMEDRIVE',
  'HOMEPATH',
]

const ALLOWED = new Set([...OF_UNIX, ...OF_WINDOWS])

export function safeEnvironment(origin: Record<string, string | undefined>): Record<string, string> {
  const output: Record<string, string> = {}
  for (const [k, v] of Object.entries(origin)) {
    if (v === undefined) continue
    if (ALLOWED.has(k.toUpperCase()) || k.startsWith('LC_')) output[k] = v
  }
  return output
}
