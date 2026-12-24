import { expect, test } from 'bun:test'
import type { MeetingSnippet } from '@broto/types'
import { momentSpeech, noteBlocks } from './aiNotes'

const speech = (id: string, text: string): MeetingSnippet => ({
  id,
  reuniaoId: 'r',
  quem: 'outros',
  inicioMs: 0,
  fimMs: 1000,
  texto: text,
})

test('the summary becomes blocks: titles, indented bullets and next steps', () => {
  const b = noteBlocks(
    'Launch alignment.\n\n### Date\n- Thursday, 10am\n  - if late, Monday\n\n### Next steps\n- [ ] Beto: review\n- [x] Ana: announcement',
    '',
    [],
  )
  expect(
    b.map((x) => (x.tipo === 'titulo' ? `# ${x.texto}` : `${x.tipo}:${x.nivel}:${x.tarefa}:${x.texto}`)),
  ).toEqual([
    'paragrafo:0:null:Launch alignment.',
    '# Date',
    'item:0:null:Thursday, 10am',
    'item:1:null:if late, Monday',
    '# Next steps',
    'item:0:false:Beto: review',
    'item:0:true:Ana: announcement',
  ])
})

test("what the person noted stays as theirs; what the AI completed, as the AI's", () => {
  const notes = '- launch date\n- who writes the announcement'
  const b = noteBlocks(
    '- Launch date: Thursday at 10am\n- Seiva writes the announcement\n- The mobile app comes later',
    notes,
    [],
  )
  expect(b.map((x) => x.tipo !== 'titulo' && x.origem)).toEqual(['pessoa', 'pessoa', 'ia'])
  // a nota curta da pessoa, completada pela IA com o detalhe, continua sendo dela
  const short = noteBlocks('- Launch date: Thursday, 10am, after the Wednesday review', notes, [])
  expect(short[0]?.tipo !== 'titulo' && short[0]?.origem).toBe('pessoa')
})

test('each line points to the utterance that supports it, when there is one', () => {
  const t1 = speech('t1', 'With the review, Thursday at ten works, if we review on Wednesday.')
  const t2 = speech('t2', 'The mobile app is not part of this, it comes later.')
  const b = noteBlocks(
    '- Launch on Thursday, review on Wednesday\n- Mobile later\n- Good work everyone',
    '',
    [t1, t2],
  )
  expect(b.map((x) => (x.tipo !== 'titulo' ? x.fonte?.id : null))).toEqual(['t1', 't2', undefined])
})

test('the moment cited by the AI becomes the link to the utterance, and leaves the text', () => {
  const snippets = [
    {
      id: 't1',
      reuniaoId: 'r',
      quem: 'outros' as const,
      inicioMs: 60_000,
      fimMs: 70_000,
      texto: 'We closed in March.',
    },
    {
      id: 't2',
      reuniaoId: 'r',
      quem: 'eu' as const,
      inicioMs: 750_000,
      fimMs: 760_000,
      texto: 'Eu mando a proposta.',
    },
  ]
  const [b] = noteBlocks('- Ana manda a proposta na sexta [12:31]', '', snippets)
  expect(b?.tipo !== 'titulo' && [b?.texto, b?.fonte?.id, b?.citada]).toEqual([
    'Ana manda a proposta na sexta',
    't2',
    true,
  ])
  expect(momentSpeech(snippets, 65_000)?.id).toBe('t1')
  expect(momentSpeech(snippets, 400_000)).toBeNull()
})
