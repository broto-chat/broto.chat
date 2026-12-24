import { describe, expect, test } from 'bun:test'
import { summaryInLanguage } from './auditLanguage'

describe('audit summaries in the account language', () => {
  test('an English record reads in Portuguese', () => {
    expect(summaryInLanguage('pt-BR', 'agente.criado', 'Created the agent Zeca')).toBe('Criou o agente Zeca')
  })

  test('switching back to English restores the original', () => {
    const portuguese = summaryInLanguage('pt-BR', 'agente.canal', 'Moved Zeca from #a to #b')

    expect(portuguese).toBe('Levou Zeca de #a para #b')
    expect(summaryInLanguage('en', 'agente.canal', portuguese)).toBe('Moved Zeca from #a to #b')
  })

  test('English stays in English', () => {
    expect(summaryInLanguage('en', 'agente.criado', 'Created the agent Zeca')).toBe('Created the agent Zeca')
  })

  test('stored field names read as words in an English account', () => {
    expect(summaryInLanguage('en', 'agente.alterado', 'Changed funcao of Seiva')).toBe(
      'Changed function of Seiva',
    )
  })

  test('text the person wrote is left alone', () => {
    expect(summaryInLanguage('pt-BR', 'agente.criado', 'anything else')).toBe('anything else')
  })

  test.each([
    ['agente.lote', 'Changed 3 agents in bulk'],
    ['habilidade.importada', '2 skills imported from x'],
    ['auditoria.exportada', 'Exported 3 audit events (download)'],
    ['conta_ia.indisponivel', 'The AI account X became at the limit'],
    ['contrato.verificado', 'Ana verified PR 2 of a/b: approved'],
    ['contrato.verificado', 'Ana checked the contract of a: did not pass'],
    ['zeladoria.decisao', 'Ana decided to leave it for later: x'],
    ['zeladoria.pasta_apagada', 'The housekeeping deleted the folder of Zeca, as decided'],
    ['comando.executado', 'Ana ran `ls`: exit 0'],
    ['comando.processo', 'Ana started `ls` in the background'],
    ['gestao.proposta', 'Ana proposed: T (2 changes)'],
  ])('%s has a Portuguese sentence', (type, summary) => {
    expect(summaryInLanguage('pt-BR', type, summary)).not.toBe(summary)
  })

  test('each part of a cleanup is translated', () => {
    const summary = 'The housekeeping cleaned 2 work copy(ies), 1 unused clone(s) (2,0 GB)'

    expect(summaryInLanguage('pt-BR', 'zeladoria.limpeza', summary)).toBe(
      'A zeladoria limpou 2 cópia(s) de trabalho, 1 clone(s) parado(s) (2,0 GB)',
    )
  })
})
