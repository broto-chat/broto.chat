import { catalogosDoTipos } from '@broto/tipos'
import type { en } from './en'
import { agente } from './pt-BR/agente'
import { ajustes } from './pt-BR/ajustes'
import { ajustesAdicionaConta } from './pt-BR/ajustesAdicionaConta'
import { ajustesApps } from './pt-BR/ajustesApps'
import { ajustesAppsSub } from './pt-BR/ajustesAppsSub'
import { ajustesAutonomia } from './pt-BR/ajustesAutonomia'
import { ajustesCargos } from './pt-BR/ajustesCargos'
import { ajustesClaude } from './pt-BR/ajustesClaude'
import { ajustesCodex } from './pt-BR/ajustesCodex'
import { ajustesComputador } from './pt-BR/ajustesComputador'
import { ajustesConta } from './pt-BR/ajustesConta'
import { ajustesExemplos } from './pt-BR/ajustesExemplos'
import { ajustesGithub } from './pt-BR/ajustesGithub'
import { ajustesHistorico } from './pt-BR/ajustesHistorico'
import { ajustesIa } from './pt-BR/ajustesIa'
import { ajustesIndice } from './pt-BR/ajustesIndice'
import { ajustesMaquinas } from './pt-BR/ajustesMaquinas'
import { ajustesMaquinasSub } from './pt-BR/ajustesMaquinasSub'
import { ajustesModelosLocais } from './pt-BR/ajustesModelosLocais'
import { ajustesNotch } from './pt-BR/ajustesNotch'
import { ajustesOndeRoda } from './pt-BR/ajustesOndeRoda'
import { ajustesPadroes } from './pt-BR/ajustesPadroes'
import { ajustesPagina } from './pt-BR/ajustesPagina'
import { ajustesParear } from './pt-BR/ajustesParear'
import { ajustesPessoas } from './pt-BR/ajustesPessoas'
import { ajustesSeguranca } from './pt-BR/ajustesSeguranca'
import { ajustesServidor } from './pt-BR/ajustesServidor'
import { ajustesServidorLocal } from './pt-BR/ajustesServidorLocal'
import { ajustesSso } from './pt-BR/ajustesSso'
import { ajustesTime } from './pt-BR/ajustesTime'
import { ajustesUsoSecao } from './pt-BR/ajustesUsoSecao'
import { ajustesVisaoGeral } from './pt-BR/ajustesVisaoGeral'
import { biblioteca } from './pt-BR/biblioteca'
import { caixa } from './pt-BR/caixa'
import { casca } from './pt-BR/casca'
import { cliente } from './pt-BR/cliente'
import { comum } from './pt-BR/comum'
import { conversa } from './pt-BR/conversa'
import { equipe } from './pt-BR/equipe'
import { novoAgente } from './pt-BR/novoAgente'
import { primitivas } from './pt-BR/primitivas'
import { reunioes } from './pt-BR/reunioes'
import { trabalho } from './pt-BR/trabalho'

export const ptBR: Record<keyof typeof en, string> = {
  ...ajustes,
  ...ajustesAdicionaConta,
  ...ajustesApps,
  ...ajustesAutonomia,
  ...ajustesCargos,
  ...ajustesClaude,
  ...ajustesCodex,
  ...ajustesComputador,
  ...ajustesConta,
  ...ajustesExemplos,
  ...ajustesGithub,
  ...ajustesHistorico,
  ...ajustesIndice,
  ...ajustesMaquinas,
  ...ajustesModelosLocais,
  ...ajustesNotch,
  ...ajustesOndeRoda,
  ...ajustesPadroes,
  ...ajustesPagina,
  ...ajustesParear,
  ...ajustesPessoas,
  ...ajustesSeguranca,
  ...ajustesServidorLocal,
  ...ajustesSso,
  ...ajustesTime,
  ...ajustesUsoSecao,
  ...ajustesVisaoGeral,
  ...biblioteca,
  ...caixa,
  ...casca,
  ...cliente,
  ...comum,
  ...conversa,
  ...novoAgente,
  ...primitivas,
  ...reunioes,
  ...trabalho,
  ...ajustesAppsSub,
  ...ajustesIa,
  ...ajustesMaquinasSub,
  ...ajustesServidor,
  ...agente,
  ...equipe,
  ...catalogosDoTipos['pt-BR'],
}
