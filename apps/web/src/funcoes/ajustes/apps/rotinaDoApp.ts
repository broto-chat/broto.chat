import { type Agent, appKey, type Connection } from '@broto/tipos'
import { type Chave, t } from '../../../comum/i18n'

export interface RotinaDoApp {
  nome: string
  quando: string
  quandoTexto: string
  instrucao: (app: string) => string
}

interface ModeloDeRotina {
  nome: Chave
  quando: string
  quandoTexto: Chave
  instrucao: Chave
}

const tarefas: ModeloDeRotina = {
  nome: 'settings.apps.routine.tasks.name',
  quando: '0 9 * * 1-5',
  quandoTexto: 'settings.apps.routine.when.weekdays9',
  instrucao: 'settings.apps.routine.tasks.instruction',
}
const pagamentos: ModeloDeRotina = {
  nome: 'settings.apps.routine.payments.name',
  quando: '0 9 * * *',
  quandoTexto: 'settings.apps.routine.when.daily9',
  instrucao: 'settings.apps.routine.payments.instruction',
}
const leads: ModeloDeRotina = {
  nome: 'settings.apps.routine.leads.name',
  quando: '0 9 * * 1-5',
  quandoTexto: 'settings.apps.routine.when.weekdays9',
  instrucao: 'settings.apps.routine.leads.instruction',
}
const deploys: ModeloDeRotina = {
  nome: 'settings.apps.routine.deploys.name',
  quando: '0 9 * * 1-5',
  quandoTexto: 'settings.apps.routine.when.weekdays9',
  instrucao: 'settings.apps.routine.deploys.instruction',
}

const ROTINAS: Record<string, ModeloDeRotina> = {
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
  linear: tarefas,
  asana: tarefas,
  clickup: tarefas,
  monday: tarefas,
  atlassian: tarefas,
  stripe: pagamentos,
  paypal: pagamentos,
  square: pagamentos,
  hubspot: leads,
  pipedrive: leads,
  attio: leads,
  close: leads,
  vercel: deploys,
  netlify: deploys,
}

export function rotinaDoApp(app: string): RotinaDoApp | null {
  const m = ROTINAS[app]
  if (!m) return null
  return {
    nome: t(m.nome),
    quando: m.quando,
    quandoTexto: t(m.quandoTexto),
    instrucao: (nome) => t(m.instrucao, { app: nome }),
  }
}

export function quemFaz(
  agentes: Agent[],
  conexao: Pick<Connection, 'id'>,
  principalId: string | null,
): Agent[] {
  return agentes
    .filter((a) => !a.arquivado && (a.acessos[appKey(conexao.id)] ?? 'nenhum') !== 'nenhum')
    .sort((a, b) => Number(a.id === principalId) - Number(b.id === principalId))
}
