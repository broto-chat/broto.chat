import { afterEach, beforeEach, expect, test } from 'bun:test'
import { decide, MODOS, nomeModo, resumoPolitica } from '../autonomia'
import { ACOES_CANAL, GRUPOS_PERMISSOES } from '../equipe'
import { criaTradutor, registraTradutor } from '../i18n'
import { avisoDeVersao } from '../versoes'
import { ESCOPOS } from '../visibilidade'
import { catalogosDoTipos } from '.'

const usa = (idioma: 'en' | 'pt-BR') => {
  const t = criaTradutor<string>(catalogosDoTipos, idioma)
  registraTradutor({ t: t.t, plural: t.plural, idioma: () => idioma })
}

beforeEach(() => usa('pt-BR'))
afterEach(() => usa('en'))

test('rótulos preguiçosos seguem o idioma da tela', () => {
  expect(nomeModo('tudo')).toBe('Supervisionado')
  expect(MODOS[0]?.descricao).toContain('Pede o ok')
  expect(ESCOPOS[0]?.nome).toBe('Todo o time')
  expect(ACOES_CANAL[0]?.titulo).toBe('Mandar mensagens')
  expect(GRUPOS_PERMISSOES[0]?.titulo).toBe('Conversas')
  usa('en')
  expect(nomeModo('tudo')).toBe('Supervised')
  expect(ESCOPOS[0]?.nome).toBe('Whole team')
})

test('textos com parâmetros e plural em português', () => {
  expect(
    resumoPolitica({
      modo: 'escrita',
      regras: [{ alvo: 'cat:dinheiro', decisao: 'negar' }],
      temporario: null,
    }),
  ).toBe('Cuidadoso · 1 regra')
  expect(avisoDeVersao('1.0.0', { versaoMinimaApp: '2.0.0' })?.texto).toContain('é antigo para este servidor')
})
