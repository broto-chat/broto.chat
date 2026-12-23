import type { AjustesApp } from '@broto/tipos'
import { type CanalAtualizacao, canalValido, comparaSemver } from '@broto/tipos/versoes'
import type { ConfigApp } from '../config/config'

export function maisNova(a: string, b: string) {
  return comparaSemver(a, b) > 0
}

const VERSAO_SEGURA = /^\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?$/

export function versaoSegura(v: string) {
  if (!VERSAO_SEGURA.test(v)) throw new Error('versão inválida')
  return v
}

const limpa = (v: string) => v.replace(/^v/, '')
const MAXIMO = 10

export function valeInstalar(versao: string, atual: string, recusadas: readonly string[]) {
  return maisNova(versao, atual) && !recusadas.map(limpa).includes(limpa(versao))
}

export function recusa(recusadas: readonly string[], versao: string) {
  const v = limpa(versao)
  return [...recusadas.map(limpa).filter((x) => x !== v), v].slice(-MAXIMO)
}

export function aceitaDeNovo(recusadas: readonly string[], versao: string) {
  const v = limpa(versao)
  return recusadas.map(limpa).filter((x) => x !== v)
}

export function recusasValendo(recusadas: readonly string[], atual: string) {
  return recusadas.map(limpa).filter((x) => maisNova(x, atual))
}

export function desfeitaDepoisDeTentar<T extends { de: string }>(desfeita: T | null, versao: string) {
  return desfeita && limpa(desfeita.de) === limpa(versao) ? null : desfeita
}

interface LancamentoGithub {
  tag_name?: unknown
  draft?: unknown
  prerelease?: unknown
}

export function escolheLancamento<T extends LancamentoGithub>(
  lista: readonly T[],
  canal: CanalAtualizacao,
): T | null {
  let melhor: T | null = null
  for (const r of lista) {
    if (r.draft === true || typeof r.tag_name !== 'string') continue
    if (!/^v?\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?$/.test(r.tag_name)) continue
    if (canal !== 'beta' && (r.prerelease === true || r.tag_name.includes('-'))) continue
    if (!melhor || comparaSemver(r.tag_name, String(melhor.tag_name)) > 0) melhor = r
  }
  return melhor
}

export function ajustaAtualizacao(
  atual: ConfigApp['atualizacao'],
  pedido: NonNullable<AjustesApp['atualizacao']>,
): ConfigApp['atualizacao'] {
  const novoCanal = canalValido(pedido.canal) ? pedido.canal : atual.canal
  return {
    ...atual,
    canal: novoCanal,
    ...(typeof pedido.automatica === 'boolean' ? { automatica: pedido.automatica } : {}),
    ...(novoCanal !== atual.canal ? { disponivel: null } : {}),
    ...(pedido.desfeitaAvisada === true && atual.desfeita
      ? { desfeita: { ...atual.desfeita, avisada: true } }
      : {}),
  }
}
