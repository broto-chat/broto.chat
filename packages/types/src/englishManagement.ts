import type { ChangeTarget, ManagementItem } from './management'
import { englishValue, type ValueField } from './renamedValues'

type Data = Record<string, unknown>
type Fields = Readonly<Record<string, ValueField>>

const AGENT: Fields = {
  esforco: 'agents.effort',
  modelo: 'agents.model',
  estado: 'agents.state',
  politicaTroca: 'agents.switch_policy',
}
const ROUTINE: Fields = { quando: 'routines.schedule' }
const PERSON: Fields = { cargo: 'members.role' }
const INVITE: Fields = { cargo: 'invites.role' }

const CHANGE_FIELDS: Partial<Record<ChangeTarget, Fields>> = {
  agente: AGENT,
  rotina: ROUTINE,
  pessoa: PERSON,
  convite: INVITE,
  maquina: { tipo: 'machines.type' },
}

const ITEM_FIELDS: Partial<Record<ManagementItem['tipo'], Fields>> = {
  criar_agente: AGENT,
  alterar_agente: AGENT,
  criar_rotina: ROUTINE,
  convidar_pessoa: INVITE,
  alterar_pessoa: PERSON,
}

const convert = (data: Data, fields: Fields | undefined): Data => {
  if (!fields) return data
  const fresh = { ...data }
  for (const [key, field] of Object.entries(fields))
    if (key in fresh) fresh[key] = englishValue(field, fresh[key])
  return fresh
}

export const englishChangeData = (target: ChangeTarget, data: Data): Data =>
  convert(data, CHANGE_FIELDS[target])

const englishParticipants = (list: unknown): unknown =>
  Array.isArray(list)
    ? list.map((p: Data) => ({ ...p, tipo: englishValue('participants.type', p.tipo) }))
    : list

export function englishManagementItem(item: ManagementItem): ManagementItem {
  if (!('dados' in item)) return item
  const data = convert(item.dados as Data, ITEM_FIELDS[item.tipo])
  if (item.tipo !== 'criar_canal' && item.tipo !== 'alterar_canal')
    return { ...item, dados: data } as ManagementItem
  return {
    ...item,
    dados: {
      ...data,
      ...('entram' in data ? { entram: englishParticipants(data.entram) } : {}),
      ...('saem' in data ? { saem: englishParticipants(data.saem) } : {}),
    },
  } as ManagementItem
}
