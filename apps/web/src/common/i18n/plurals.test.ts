import { expect, test } from 'bun:test'
import { createTranslator } from '@broto/types'
import { inbox as enInbox } from './catalogs/en/inbox'
import { settingsRoles as enRoles } from './catalogs/en/settingsRoles'
import { team as enTeam } from './catalogs/en/team'
import { inbox as ptInbox } from './catalogs/pt-BR/inbox'
import { settingsRoles as ptRoles } from './catalogs/pt-BR/settingsRoles'
import { team as ptTeam } from './catalogs/pt-BR/team'

const catalogs = {
  en: { ...enInbox, ...enRoles, ...enTeam },
  'pt-BR': { ...ptInbox, ...ptRoles, ...ptTeam },
}

const texts = (language: 'en' | 'pt-BR') => {
  const { plural } = createTranslator<keyof (typeof catalogs)['en']>(catalogs, language)
  return [0, 1, 2].map((n) => [
    plural('inbox.now.free', n),
    plural('settings.roles.all.sub', n),
    plural('team.people.summary', n, {
      people: plural('team.count.people', n),
      agents: plural('team.count.agents', 2),
    }),
  ])
}

test('counts agree with 0, 1 and 2 in Portuguese', () => {
  expect(texts('pt-BR')).toEqual([
    ['0 livres', '0 pessoas · a base de todo mundo', '0 pessoas cuidam de 2 agentes'],
    ['1 livre', '1 pessoa · a base de todo mundo', '1 pessoa cuida de 2 agentes'],
    ['2 livres', '2 pessoas · a base de todo mundo', '2 pessoas cuidam de 2 agentes'],
  ])
})

test('counts agree with 0, 1 and 2 in English', () => {
  expect(texts('en')).toEqual([
    ['0 free', '0 people · everyone’s base', '0 people look after 2 agents'],
    ['1 free', '1 person · everyone’s base', '1 person looks after 2 agents'],
    ['2 free', '2 people · everyone’s base', '2 people look after 2 agents'],
  ])
})
