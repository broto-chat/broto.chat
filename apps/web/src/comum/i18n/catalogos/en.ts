import { catalogosDoTipos } from '@broto/tipos'
import { agente } from './en/agente'
import { ajustes } from './en/ajustes'
import { ajustesAdicionaConta } from './en/ajustesAdicionaConta'
import { ajustesApps } from './en/ajustesApps'
import { ajustesAppsSub } from './en/ajustesAppsSub'
import { ajustesAutonomia } from './en/ajustesAutonomia'
import { ajustesCargos } from './en/ajustesCargos'
import { ajustesClaude } from './en/ajustesClaude'
import { ajustesCodex } from './en/ajustesCodex'
import { ajustesComputador } from './en/ajustesComputador'
import { ajustesConta } from './en/ajustesConta'
import { ajustesExemplos } from './en/ajustesExemplos'
import { ajustesGithub } from './en/ajustesGithub'
import { ajustesHistorico } from './en/ajustesHistorico'
import { ajustesIa } from './en/ajustesIa'
import { ajustesIndice } from './en/ajustesIndice'
import { ajustesMaquinas } from './en/ajustesMaquinas'
import { ajustesMaquinasSub } from './en/ajustesMaquinasSub'
import { ajustesModelosLocais } from './en/ajustesModelosLocais'
import { ajustesNotch } from './en/ajustesNotch'
import { ajustesOndeRoda } from './en/ajustesOndeRoda'
import { ajustesPadroes } from './en/ajustesPadroes'
import { ajustesPagina } from './en/ajustesPagina'
import { ajustesParear } from './en/ajustesParear'
import { ajustesPessoas } from './en/ajustesPessoas'
import { ajustesSeguranca } from './en/ajustesSeguranca'
import { ajustesServidor } from './en/ajustesServidor'
import { ajustesServidorLocal } from './en/ajustesServidorLocal'
import { ajustesSso } from './en/ajustesSso'
import { ajustesTime } from './en/ajustesTime'
import { ajustesUsoSecao } from './en/ajustesUsoSecao'
import { ajustesVisaoGeral } from './en/ajustesVisaoGeral'
import { biblioteca } from './en/biblioteca'
import { caixa } from './en/caixa'
import { casca } from './en/casca'
import { cliente } from './en/cliente'
import { comum } from './en/comum'
import { conversa } from './en/conversa'
import { equipe } from './en/equipe'
import { novoAgente } from './en/novoAgente'
import { primitivas } from './en/primitivas'
import { reunioes } from './en/reunioes'
import { trabalho } from './en/trabalho'

export const en = {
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
  ...catalogosDoTipos.en,
} as const
