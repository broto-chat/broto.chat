export const INSTALAR_SERVIDOR =
  'curl -fsSL https://raw.githubusercontent.com/broto-chat/broto-chat/main/instalar.sh | sh'

export type JeitoDeAcesso = 'dominio' | 'tailscale' | 'tunel'

export const JEITOS_DE_ACESSO: { id: JeitoDeAcesso; nome: string; resumo: string }[] = [
  {
    id: 'dominio',
    nome: 'Com um domínio',
    resumo: 'O time e o celular entram de qualquer lugar, com HTTPS.',
  },
  {
    id: 'tailscale',
    nome: 'Pelo Tailscale',
    resumo: 'Só quem está na sua rede do Tailscale. Nenhuma porta aberta.',
  },
  { id: 'tunel', nome: 'Só eu, por SSH', resumo: 'Para testar. Não serve para o celular nem para o time.' },
]

export const ANTES_DE_INSTALAR: Record<JeitoDeAcesso, string> = {
  dominio:
    'Antes, aponte o domínio para o IP da VPS (um registro A no seu provedor de domínio) e deixe as portas 80 e 443 abertas.',
  tailscale:
    'Antes, instale o Tailscale na VPS e entre na sua conta. O celular e o computador também precisam dele.',
  tunel: 'Nenhuma porta fica aberta: no fim aparece o comando do túnel SSH para rodar neste computador.',
}

export const DEPOIS_DE_INSTALAR: Record<JeitoDeAcesso, string> = {
  dominio: 'No fim, o broto abre em https:// e o seu domínio. Use esse endereço aqui em "Num servidor".',
  tailscale: 'No fim aparece um endereço que termina em .ts.net. Use-o aqui em "Num servidor".',
  tunel:
    'Rode o túnel que aparece no fim e entre aqui em "Num servidor" com o endereço local que ele mostra.',
}

export function dominioValido(d: string): boolean {
  const v = d.trim().toLowerCase()
  if (v.length > 253) return false
  const partes = v.split('.')
  return (
    partes.length >= 2 &&
    partes.every((p) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(p)) &&
    /[a-z]/.test(partes.at(-1) ?? '')
  )
}

export function limpaDominio(d: string): string {
  const v = d.trim().slice(0, 300)
  const esquema = v.indexOf('://')
  const semEsquema = esquema >= 0 && /^[a-z]+$/i.test(v.slice(0, esquema)) ? v.slice(esquema + 3) : v
  let fim = semEsquema.length
  for (const c of ['/', '?', '#']) {
    const i = semEsquema.indexOf(c)
    if (i >= 0 && i < fim) fim = i
  }
  return semEsquema.slice(0, fim).toLowerCase()
}

export type ComandoDeInstalar = { antes: string; depois: string } & ({ comando: string } | { erro: string })

export function comandoDeInstalar(jeito: JeitoDeAcesso, dominio = ''): ComandoDeInstalar {
  const base = { antes: ANTES_DE_INSTALAR[jeito], depois: DEPOIS_DE_INSTALAR[jeito] }
  if (jeito === 'tunel') return { comando: INSTALAR_SERVIDOR, ...base }
  if (jeito === 'tailscale') return { comando: `${INSTALAR_SERVIDOR} -s -- --tailscale`, ...base }
  const d = limpaDominio(dominio)
  if (!dominioValido(d)) return { erro: 'Escreva o domínio, como broto.suaempresa.com.', ...base }
  return { comando: `${INSTALAR_SERVIDOR} -s -- --dominio ${d}`, ...base }
}

export function instrucoesDeInstalar(jeito: JeitoDeAcesso, dominio = ''): string {
  const c = comandoDeInstalar(jeito, dominio)
  if ('erro' in c) return c.erro
  return [
    'Para instalar o broto.chat num servidor Linux (uma VPS, por exemplo):',
    '',
    `1. ${c.antes}`,
    '2. Entre no servidor por SSH.',
    `3. Rode: ${c.comando}`,
    `4. ${c.depois.replace('aqui em "Num servidor"', 'no app do broto.chat, em "Num servidor", e no celular pelo QR de Ajustes > Celular')}`,
  ].join('\n')
}
