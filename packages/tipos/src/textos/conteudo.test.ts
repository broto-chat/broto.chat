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

describe('textos de conteúdo', () => {
  test('modelos do cérebro saem em inglês por padrão e em português quando a tela pede', () => {
    const tipo = MODELOS_CEREBRO.geral?.tipos.find((t) => t.id === 'processo')
    expect(tipo?.nome).toBe('Process')
    expect(tipo?.secoes[1]?.titulo).toBe('Step by step')
    emPortugues()
    expect(tipo?.nome).toBe('Processo')
    expect(tipo?.secoes[1]?.titulo).toBe('Passo a passo')
    expect(TIPO_SOLTO.descricao).toBe('Sem tipo')
  })

  test('habilidades prontas, modelos de reunião e pedido de regra seguem o idioma', () => {
    expect(HABILIDADES_PRONTAS[1]?.titulo).toBe('Meeting minutes')
    expect(MODELOS_REUNIAO[0]?.secoes).toContain('### Decisions')
    expect(pedidoDeRegra('x')).toContain('> x')
    emPortugues()
    expect(HABILIDADES_PRONTAS[1]?.titulo).toBe('Ata de reunião')
    expect(MODELOS_REUNIAO[0]?.secoes).toContain('### Decisões')
    expect(pedidoDeRegra('x')).toContain('Transforme esta minha correção')
  })

  test('nenhum campo traduzido sobra como chave', () => {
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
