import { ajustes } from './en/ajustes'
import { ajustesAdicionaConta } from './en/ajustesAdicionaConta'
import { ajustesApps } from './en/ajustesApps'
import { ajustesAutonomia } from './en/ajustesAutonomia'
import { ajustesCargos } from './en/ajustesCargos'
import { ajustesClaude } from './en/ajustesClaude'
import { ajustesCodex } from './en/ajustesCodex'
import { ajustesComputador } from './en/ajustesComputador'
import { ajustesConta } from './en/ajustesConta'
import { ajustesExemplos } from './en/ajustesExemplos'
import { ajustesGithub } from './en/ajustesGithub'
import { ajustesHistorico } from './en/ajustesHistorico'
import { ajustesIndice } from './en/ajustesIndice'
import { ajustesMaquinas } from './en/ajustesMaquinas'
import { ajustesModelosLocais } from './en/ajustesModelosLocais'
import { ajustesNotch } from './en/ajustesNotch'
import { ajustesOndeRoda } from './en/ajustesOndeRoda'
import { ajustesPadroes } from './en/ajustesPadroes'
import { ajustesPagina } from './en/ajustesPagina'
import { ajustesParear } from './en/ajustesParear'
import { ajustesPessoas } from './en/ajustesPessoas'
import { ajustesSeguranca } from './en/ajustesSeguranca'
import { ajustesServidorLocal } from './en/ajustesServidorLocal'
import { ajustesSso } from './en/ajustesSso'
import { ajustesTime } from './en/ajustesTime'
import { ajustesUsoSecao } from './en/ajustesUsoSecao'
import { ajustesVisaoGeral } from './en/ajustesVisaoGeral'
import { biblioteca } from './en/biblioteca'
import { casca } from './en/casca'
import { cliente } from './en/cliente'
import { comum } from './en/comum'
import { primitivas } from './en/primitivas'
import { reunioes } from './en/reunioes'
import { trabalho } from './en/trabalho'

export const en = {
  ...ajustes,
  ...ajustesNotch,
  ...ajustesParear,
  ...ajustesClaude,
  ...ajustesPadroes,
  ...ajustesOndeRoda,
  ...ajustesVisaoGeral,
  ...ajustesHistorico,
  ...ajustesModelosLocais,
  ...ajustesServidorLocal,
  ...ajustesCodex,
  ...ajustesGithub,
  ...ajustesMaquinas,
  ...ajustesAutonomia,
  ...ajustesCargos,
  ...ajustesAdicionaConta,
  ...ajustesPessoas,
  ...ajustesIndice,
  ...ajustesPagina,
  ...ajustesSeguranca,
  ...ajustesUsoSecao,
  ...ajustesTime,
  ...ajustesSso,
  ...ajustesConta,
  ...ajustesComputador,
  ...ajustesApps,
  ...ajustesExemplos,
  ...biblioteca,
  ...trabalho,
  ...casca,
  ...cliente,
  ...comum,
  ...primitivas,
  ...reunioes,
} as const
