const DO_UNIX = [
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

const DO_WINDOWS = [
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

const PERMITIDAS = new Set([...DO_UNIX, ...DO_WINDOWS])

export function ambienteSeguro(origem: Record<string, string | undefined>): Record<string, string> {
  const saida: Record<string, string> = {}
  for (const [k, v] of Object.entries(origem)) {
    if (v === undefined) continue
    if (PERMITIDAS.has(k.toUpperCase()) || k.startsWith('LC_')) saida[k] = v
  }
  return saida
}
