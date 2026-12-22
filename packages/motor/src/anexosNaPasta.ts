import type { Banco } from '@broto/db'
import { TabelaAnexos } from '@broto/db/anexosDaHabilidade'
import { type Habilidade, pastaDaHabilidade } from '@broto/tipos'

const MAX_NO_TEXTO = 20_000

export async function anexosNaPasta(
  db: Banco,
  h: Pick<Habilidade, 'id' | 'nome'>,
  escrever: (caminho: string, dados: Buffer) => Promise<void>,
): Promise<string> {
  const anexos = new TabelaAnexos(db).lista(h.id)
  if (!anexos.length) return ''
  const pasta = pastaDaHabilidade(h.nome)
  const nomes = anexos.map((a) => a.caminho).join(', ')
  try {
    for (const a of anexos) await escrever(`${pasta}/${a.caminho}`, Buffer.from(a.conteudo, 'utf8'))
    return `\n\nThis skill's files are in your folder, at ${pasta}/: ${nomes}. Where the steps cite one of these paths, use that folder.`
  } catch {
    const juntos = anexos.map((a) => `--- ${a.caminho}\n${a.conteudo}`).join('\n')
    return juntos.length <= MAX_NO_TEXTO
      ? `\n\nThe files of this skill could not be put in your folder. They are:\n${juntos}`
      : `\n\nThis skill has files (${nomes}), but they could not be put in your folder right now.`
  }
}
