import { englishGroupKeys } from './renamedTools'
import type { Access } from './tools'

const PROGRAM_OR_TEST =
  /\b(dev|desenvolvedora?|programadora?|engenheira?|engenheiro|full[\s-]?stack|front[\s-]?end|back[\s-]?end|mobile|qa|q\.a|quality|testes?|tester|sre|devops)\b/i

export function programOrTest(fn: string) {
  const role = fn.split(/[:;,.(—–]|\s-\s/)[0] ?? ''
  return PROGRAM_OR_TEST.test(role.normalize('NFD').replace(/[̀-ͯ]/g, ''))
}

export function roleAccesses(fn: string, asked: Record<string, Access> = {}): Record<string, Access> {
  const requests = englishGroupKeys(asked)
  if (!programOrTest(fn)) return requests
  return { comandos: 'write', files: 'write', ...requests }
}
