import { type Agent, appKey, type Connection } from '@broto/types'
import { type Key, t } from '../../../common/i18n'

export interface AppRoutine {
  nome: string
  quando: string
  quandoTexto: string
  instrucao: (app: string) => string
}

interface RoutineModel {
  nome: Key
  quando: string
  quandoTexto: Key
  instrucao: Key
}

const tasks: RoutineModel = {
  nome: 'settings.apps.routine.tasks.name',
  quando: '0 9 * * 1-5',
  quandoTexto: 'settings.apps.routine.when.weekdays9',
  instrucao: 'settings.apps.routine.tasks.instruction',
}
const payments: RoutineModel = {
  nome: 'settings.apps.routine.payments.name',
  quando: '0 9 * * *',
  quandoTexto: 'settings.apps.routine.when.daily9',
  instrucao: 'settings.apps.routine.payments.instruction',
}
const leads: RoutineModel = {
  nome: 'settings.apps.routine.leads.name',
  quando: '0 9 * * 1-5',
  quandoTexto: 'settings.apps.routine.when.weekdays9',
  instrucao: 'settings.apps.routine.leads.instruction',
}
const deploys: RoutineModel = {
  nome: 'settings.apps.routine.deploys.name',
  quando: '0 9 * * 1-5',
  quandoTexto: 'settings.apps.routine.when.weekdays9',
  instrucao: 'settings.apps.routine.deploys.instruction',
}

const ROUTINES: Record<string, RoutineModel> = {
  github: {
    nome: 'settings.apps.routine.github.name',
    quando: '0 9 * * 1-5',
    quandoTexto: 'settings.apps.routine.when.weekdays9',
    instrucao: 'settings.apps.routine.github.instruction',
  },
  sentry: {
    nome: 'settings.apps.routine.sentry.name',
    quando: '0 9,15 * * 1-5',
    quandoTexto: 'settings.apps.routine.when.weekdays9and15',
    instrucao: 'settings.apps.routine.sentry.instruction',
  },
  intercom: {
    nome: 'settings.apps.routine.intercom.name',
    quando: '0 9,14 * * 1-5',
    quandoTexto: 'settings.apps.routine.when.weekdays9and14',
    instrucao: 'settings.apps.routine.intercom.instruction',
  },
  linear: tasks,
  asana: tasks,
  clickup: tasks,
  monday: tasks,
  atlassian: tasks,
  stripe: payments,
  paypal: payments,
  square: payments,
  hubspot: leads,
  pipedrive: leads,
  attio: leads,
  close: leads,
  vercel: deploys,
  netlify: deploys,
}

export function appRoutine(app: string): AppRoutine | null {
  const m = ROUTINES[app]
  if (!m) return null
  return {
    nome: t(m.nome),
    quando: m.quando,
    quandoTexto: t(m.quandoTexto),
    instrucao: (nome) => t(m.instrucao, { app: nome }),
  }
}

export function whoDoes(agents: Agent[], connection: Pick<Connection, 'id'>, mainId: string | null): Agent[] {
  return agents
    .filter((a) => !a.arquivado && (a.acessos[appKey(connection.id)] ?? 'nenhum') !== 'nenhum')
    .sort((a, b) => Number(a.id === mainId) - Number(b.id === mainId))
}
