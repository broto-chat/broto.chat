import type { Acesso } from './ferramentas'

const PROGRAMA_OU_TESTA =
  /\b(dev|desenvolvedora?|programadora?|engenheira?|engenheiro|full[\s-]?stack|front[\s-]?end|back[\s-]?end|mobile|qa|q\.a|quality|testes?|tester|sre|devops)\b/i

export function programaOuTesta(funcao: string) {
  const papel = funcao.split(/[:;,.(—–]|\s-\s/)[0] ?? ''
  return PROGRAMA_OU_TESTA.test(papel.normalize('NFD').replace(/[̀-ͯ]/g, ''))
}

export function acessosDoPapel(funcao: string, pedidos: Record<string, Acesso> = {}): Record<string, Acesso> {
  if (!programaOuTesta(funcao)) return pedidos
  return { comandos: 'escrever', arquivos: 'escrever', ...pedidos }
}
