export type Theme = 'sistema' | 'escuro' | 'claro'

export function applyTheme(t: Theme) {
  if (t === 'sistema') document.documentElement.removeAttribute('data-tema')
  else document.documentElement.setAttribute('data-tema', t)
}

export const savedTheme = (): Theme => {
  try {
    return (localStorage.getItem('broto-tema') as Theme | null) ?? 'escuro'
  } catch {
    return 'escuro'
  }
}

export function saveTheme(t: Theme) {
  applyTheme(t)
  try {
    localStorage.setItem('broto-tema', t)
  } catch {}
}
