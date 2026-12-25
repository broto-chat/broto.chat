import { expect, test } from 'bun:test'
import { ALL_PERMISSIONS } from '@broto/types'
import { translateInLanguage } from './http/language'
import { PERMISSION_ACTIONS } from './http/permissionActions'

const refusal = 'Your role does not allow you to {action}. Ask whoever manages the team.'

test('the refusal by role comes whole in the language of the person', () => {
  const action = PERMISSION_ACTIONS['apps.conectar']
  expect(translateInLanguage('pt-BR', refusal, { action })).toBe(
    'Seu cargo não deixa conectar apps. Peça a quem cuida do time.',
  )
  expect(translateInLanguage('en', refusal, { action })).toBe(
    'Your role does not allow you to connect apps. Ask whoever manages the team.',
  )
})

test('every permission has its action translated', () => {
  const untranslated = ALL_PERMISSIONS.filter(
    (p) => translateInLanguage('pt-BR', PERMISSION_ACTIONS[p]) === PERMISSION_ACTIONS[p],
  )
  expect(untranslated).toEqual([])
})
