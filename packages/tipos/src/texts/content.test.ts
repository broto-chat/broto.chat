import { afterEach, describe, expect, test } from 'bun:test'
import { MODELOS_CEREBRO, TIPO_SOLTO } from '../cerebro'
import { pedidoDeRegra } from '../contrato'
import { criaTradutor, registraTradutor } from '../i18n'
import { HABILIDADES_PRONTAS } from '../memoria'
import { MODELOS_REUNIAO } from '../reuniao'
import { catalogosDoTipos } from '.'

const emPortugues = () =>
  registraTradutor({
    ...criaTradutor<string>(catalogosDoTipos, 'pt-BR'),
    idioma: () => 'pt-BR',
  })

afterEach(() =>
  registraTradutor({
    ...criaTradutor<string>(catalogosDoTipos, 'en'),
    idioma: () => 'en',
  }),
)

describe('content texts', () => {
  test('brain templates come out in English by default and in Portuguese when the screen asks', () => {
    const tipo = MODELOS_CEREBRO.geral?.tipos.find((t) => t.id === 'processo')
    expect(tipo?.nome).toBe('Process')
    expect(tipo?.secoes[1]?.titulo).toBe('Step by step')
    emPortugues()
    expect(tipo?.nome).toBe('Processo')
    expect(tipo?.secoes[1]?.titulo).toBe('Passo a passo')
    expect(TIPO_SOLTO.descricao).toBe('Sem tipo')
  })

  test('ready skills, meeting templates and rule request follow the language', () => {
    expect(HABILIDADES_PRONTAS[1]?.titulo).toBe('Meeting minutes')
    expect(MODELOS_REUNIAO[0]?.secoes).toContain('### Decisions')
    expect(pedidoDeRegra('x')).toContain('> x')
    emPortugues()
    expect(HABILIDADES_PRONTAS[1]?.titulo).toBe('Ata de reunião')
    expect(MODELOS_REUNIAO[0]?.secoes).toContain('### Decisões')
    expect(pedidoDeRegra('x')).toContain('Transforme esta minha correção')
  })

  test('no translated field is left over as a key', () => {
    const textos = [
      ...Object.values(MODELOS_CEREBRO).flatMap((m) => [m.nome, m.descricao]),
      ...Object.values(MODELOS_CEREBRO).flatMap((m) =>
        m.tipos.flatMap((t) => [t.nome, t.descricao, ...t.secoes.flatMap((s) => [s.titulo, s.dica])]),
      ),
      ...HABILIDADES_PRONTAS.flatMap((h) => [h.titulo, h.descricao, h.instrucao]),
      ...MODELOS_REUNIAO.flatMap((m) => [m.nome, m.secoes]),
    ]
    for (const t of textos) expect(t).not.toMatch(/^(brain|skills|meetingTemplates)\./)
  })
})
