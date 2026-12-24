export interface SkillOrigin {
  repositorio: string
  caminho: string
  commit: string
}

export function skillOriginUrl(o: SkillOrigin): string {
  const path = o.caminho.split('/').map(encodeURIComponent).join('/')
  return `https://github.com/${o.repositorio}/blob/${o.commit}/${path}`
}
