import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { BRAIN_MODELS, LOOSE_TYPE } from '../brain'
import { ruleRequest } from '../contract'
import { createTranslator, registerTranslator } from '../i18n'
import { MEETING_MODELS } from '../meeting'
import { READY_SKILLS } from '../memory'
import { typeCatalogs } from '.'

const inPortuguese = () =>
  registerTranslator({
    ...createTranslator<string>(typeCatalogs, 'pt-BR'),
    idioma: () => 'pt-BR',
  })

const inEnglish = () =>
  registerTranslator({
    ...createTranslator<string>(typeCatalogs, 'en'),
    idioma: () => 'en',
  })

beforeEach(inEnglish)
afterEach(inEnglish)

describe('content texts', () => {
  test('brain templates come out in English by default and in Portuguese when the screen asks', () => {
    const type = BRAIN_MODELS.geral?.tipos.find((t) => t.id === 'processo')
    expect(type?.nome).toBe('Process')
    expect(type?.secoes[1]?.titulo).toBe('Step by step')
    inPortuguese()
    expect(type?.nome).toBe('Processo')
    expect(type?.secoes[1]?.titulo).toBe('Passo a passo')
    expect(LOOSE_TYPE.descricao).toBe('Sem tipo')
  })

  test('ready skills, meeting templates and rule request follow the language', () => {
    expect(READY_SKILLS[1]?.titulo).toBe('Meeting minutes')
    expect(MEETING_MODELS[0]?.secoes).toContain('### Decisions')
    expect(ruleRequest('x')).toContain('> x')
    inPortuguese()
    expect(READY_SKILLS[1]?.titulo).toBe('Ata de reunião')
    expect(MEETING_MODELS[0]?.secoes).toContain('### Decisões')
    expect(ruleRequest('x')).toContain('Transforme esta minha correção')
  })

  test('no translated field is left over as a key', () => {
    const texts = [
      ...Object.values(BRAIN_MODELS).flatMap((m) => [m.nome, m.descricao]),
      ...Object.values(BRAIN_MODELS).flatMap((m) =>
        m.tipos.flatMap((t) => [t.nome, t.descricao, ...t.secoes.flatMap((s) => [s.titulo, s.dica])]),
      ),
      ...READY_SKILLS.flatMap((h) => [h.titulo, h.descricao, h.instrucao]),
      ...MEETING_MODELS.flatMap((m) => [m.nome, m.secoes]),
    ]
    for (const t of texts) expect(t).not.toMatch(/^(brain|skills|meetingTemplates)\./)
  })
})
