import { expect, test } from 'bun:test'
import { markdownConversation } from './markdownConversation'

test('the conversation becomes Markdown, with what came along and in the workspace time zone', () => {
  const md = markdownConversation({
    idioma: 'pt-BR',
    titulo: '#tarefas',
    onde: 'Broto.chat',
    fuso: 'America/Maceio',
    exportadaEm: Date.parse('2026-12-16T01:00:00Z'),
    mensagens: [
      {
        autor: 'Enrick',
        mensagem: {
          texto: 'Seiva, revise o PR.',
          criadoEm: Date.parse('2026-12-15T12:00:00Z'),
          partes: [{ tipo: 'attachment', id: 'a1', nome: 'print.png', mime: 'image/png', tamanho: 2048 }],
          respostas: 2,
        },
      },
      {
        autor: 'Seiva',
        mensagem: {
          texto: 'Feito.',
          criadoEm: Date.parse('2026-12-15T12:05:00Z'),
          partes: [
            { tipo: 'delivery', entregaId: 'e1', titulo: 'Revisão', formato: 'md', resumo: '' },
            {
              tipo: 'poll',
              pergunta: 'Mergear?',
              opcoes: ['Sim', 'Não'],
              multipla: false,
              votos: { p1: [0], p2: [0] },
              fechaEm: 0,
              fechada: true,
            },
            { tipo: 'steps', itens: [] },
          ],
        },
      },
    ],
  })
  expect(md).toContain('# #tarefas')
  expect(md).toContain('exportada em 15/12/2026, 22:00 (America/Maceio)')
  expect(md).toContain('**Enrick** · 15/12/2026, 09:00')
  expect(md).toContain('> Anexo: print.png (2 KB)')
  expect(md).toContain('_2 respostas na thread._')
  expect(md).toContain('> Entrega: Revisão (MD)')
  expect(md).toContain('> - Sim: 2 votos')
  expect(md.endsWith('\n')).toBe(true)
})

test('empty conversation', () => {
  expect(
    markdownConversation({
      idioma: 'pt-BR',
      titulo: 'x',
      onde: 'y',
      fuso: 'UTC',
      exportadaEm: 0,
      mensagens: [],
    }),
  ).toContain('_Nenhuma mensagem._')
})

test('in English, dates, labels and sizes come out in English', () => {
  const md = markdownConversation({
    idioma: 'en',
    titulo: '#tasks',
    onde: 'Broto.chat',
    fuso: 'UTC',
    exportadaEm: Date.parse('2026-12-24T14:07:00Z'),
    mensagens: [
      {
        autor: 'Ana',
        mensagem: {
          texto: '',
          criadoEm: Date.parse('2026-12-24T14:00:00Z'),
          partes: [{ tipo: 'attachment', id: 'a1', nome: 'v.mp4', mime: 'video/mp4', tamanho: 1572864 }],
          respostas: 1,
        },
      },
    ],
  })
  expect(md).toContain('exported on 12/24/2026, 02:07 PM (UTC)')
  expect(md).toContain('> Attachment: v.mp4 (1.5 MB)')
  expect(md).toContain('_1 reply in the thread._')
})
