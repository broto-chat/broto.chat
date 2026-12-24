import { describe, expect, test } from 'bun:test'
import { ATTACHMENT_LIMITS, acceptedAttachment, filterAttachments } from './skillAttachments'

describe('attachments of a skill', () => {
  test('text only, on a path inside the folder', () => {
    expect(acceptedAttachment('scripts/checa.sh')).toBe(true)
    expect(acceptedAttachment('referencia.md')).toBe(true)
    expect(acceptedAttachment('SKILL.md')).toBe(false)
    expect(acceptedAttachment('logo.png')).toBe(false)
    expect(acceptedAttachment('.env')).toBe(false)
    expect(acceptedAttachment('scripts/.segredo.sh')).toBe(false)
    expect(acceptedAttachment('../fora.sh')).toBe(false)
    expect(acceptedAttachment('/etc/passwd.txt')).toBe(false)
    expect(acceptedAttachment('a\\b.sh')).toBe(false)
    expect(acceptedAttachment('Makefile')).toBe(false)
  })

  test('size and count limits, and binaries left out', () => {
    const large = 'x'.repeat(ATTACHMENT_LIMITS.bytes + 1)
    const r = filterAttachments([
      { caminho: 'b.sh', conteudo: 'echo b' },
      { caminho: 'a.sh', conteudo: 'echo a' },
      { caminho: 'grande.txt', conteudo: large },
      { caminho: 'binario.txt', conteudo: 'a\u0000b' },
      { caminho: 'foto.png', conteudo: 'x' },
    ])
    expect(r.aceitos.map((a) => a.caminho)).toEqual(['a.sh', 'b.sh'])
    expect(r.fora.map((f) => f.caminho).sort()).toEqual(['binario.txt', 'foto.png', 'grande.txt'])
    const many = Array.from({ length: ATTACHMENT_LIMITS.arquivos + 2 }, (_, i) => ({
      caminho: `f${String(i).padStart(2, '0')}.md`,
      conteudo: 'x',
    }))
    expect(filterAttachments(many).aceitos).toHaveLength(ATTACHMENT_LIMITS.arquivos)
  })
})
