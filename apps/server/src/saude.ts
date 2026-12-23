import { statfsSync } from 'node:fs'
import { type Config, enderecoLocal, VERSAO } from '@broto/config'
import type { Banco } from '@broto/db'
import type { EstadoSaude, Idioma, LinhaSaude, Maquina, SaudeServidor, Workspace } from '@broto/tipos'
import { comparaSemver } from '@broto/tipos/versoes'
import { traduzNoIdioma } from './http/idioma'

const DIA = 86_400_000
const GB = 1024 ** 3

export interface EstadoVersao {
  atual: string
  anterior: string | null
  voltou: boolean
  desde: number
}

export interface UltimaCopia {
  em: number
  destino: string
}

export const comparaVersao = (a: string, b: string): number => Math.sign(comparaSemver(a, b))

export function registraVersao(db: Banco, versao: string, agora = Date.now()): EstadoVersao {
  const antes = db.estadoServidor<EstadoVersao>('versao')
  if (antes && antes.valor.atual === versao) return antes.valor
  const novo: EstadoVersao = {
    atual: versao,
    anterior: antes?.valor.atual ?? null,
    voltou: antes ? comparaVersao(versao, antes.valor.atual) < 0 : false,
    desde: agora,
  }
  db.defineEstadoServidor('versao', novo, agora)
  return novo
}

export function registraCopia(db: Banco, destino: string, agora = Date.now()) {
  db.defineEstadoServidor('copia', { em: agora, destino } satisfies UltimaCopia, agora)
}

export function lerDisco(pasta: string): { livre: number; total: number } | null {
  try {
    const s = statfsSync(pasta)
    return { livre: s.bavail * s.bsize, total: s.blocks * s.bsize }
  } catch {
    return null
  }
}

const gb = (b: number, idioma: Idioma) => {
  const n = (b / GB).toFixed(1)
  return `${idioma === 'pt-BR' ? n.replace('.', ',') : n} GB`
}
const pior = (l: LinhaSaude[]): EstadoSaude =>
  l.some((x) => x.estado === 'problema')
    ? 'problema'
    : l.some((x) => x.estado === 'atencao')
      ? 'atencao'
      : 'ok'

export interface EntradaSaude {
  versao: string
  canal: string
  publicUrl: string
  versaoRegistrada: EstadoVersao | null
  copia: UltimaCopia | null
  disco: { livre: number; total: number } | null
  maquinas: Pick<Maquina, 'id' | 'nome' | 'estado' | 'sistema' | 'erro' | 'ultimoSinal'>[]
  agora: number
}

export function montaSaude(e: EntradaSaude, idioma: Idioma = 'en'): SaudeServidor {
  const linhas: LinhaSaude[] = []
  const t = (texto: string, campos?: Record<string, string | number>) => traduzNoIdioma(idioma, texto, campos)

  linhas.push({
    id: 'versao',
    titulo: t('Version'),
    detalhe: t('{version}, {channel} channel', {
      version: e.versao,
      channel: t(e.canal === 'beta' ? 'beta' : 'stable'),
    }),
    estado: 'ok',
    acao: null,
  })

  const v = e.versaoRegistrada
  if (!v) {
    linhas.push({
      id: 'atualizacao',
      titulo: t('Last update'),
      detalhe: t('No record yet'),
      estado: 'ok',
      acao: null,
    })
  } else if (v.voltou) {
    linhas.push({
      id: 'atualizacao',
      titulo: t('Last update'),
      detalhe: t('Rolled back to {current}: {previous} did not come up', {
        current: v.atual,
        previous: v.anterior ?? '',
      }),
      estado: 'problema',
      acao: { id: 'atualizar', rotulo: t('Update') },
    })
  } else {
    linhas.push({
      id: 'atualizacao',
      titulo: t('Last update'),
      detalhe: v.anterior
        ? t('From {previous} to {current}', { previous: v.anterior, current: v.atual })
        : t('Installed on {current}', { current: v.atual }),
      estado: 'ok',
      acao: null,
    })
  }

  const idade = e.copia ? e.agora - e.copia.em : null
  linhas.push(
    !e.copia || idade === null
      ? {
          id: 'copia',
          titulo: t('Last backup'),
          detalhe: t('No backup made yet'),
          estado: 'atencao',
          acao: { id: 'copiar', rotulo: t('Back up now') },
        }
      : {
          id: 'copia',
          titulo: t('Last backup'),
          detalhe: t('{destination}, {days} day(s) ago', {
            destination: e.copia.destino,
            days: Math.max(0, Math.floor(idade / DIA)),
          }),
          estado: idade > 7 * DIA ? 'problema' : idade > 3 * DIA ? 'atencao' : 'ok',
          acao: idade > 3 * DIA ? { id: 'copiar', rotulo: t('Back up now') } : null,
        },
  )

  const seguro = e.publicUrl.startsWith('https://')
  const local = enderecoLocal(e.publicUrl)
  linhas.push({
    id: 'https',
    titulo: 'HTTPS',
    detalhe: seguro
      ? t('On')
      : local
        ? t('Only on this computer, without HTTPS')
        : t('No HTTPS. Passwords travel in the clear'),
    estado: seguro || local ? 'ok' : 'problema',
    acao: seguro || local ? null : { id: 'https', rotulo: t('Turn on HTTPS') },
  })

  if (e.disco) {
    const fracao = e.disco.total > 0 ? e.disco.livre / e.disco.total : 1
    const estado: EstadoSaude =
      fracao < 0.05 || e.disco.livre < 0.5 * GB ? 'problema' : fracao < 0.15 ? 'atencao' : 'ok'
    linhas.push({
      id: 'disco',
      titulo: t('Disk space'),
      detalhe: t('{free} free of {total}', {
        free: gb(e.disco.livre, idioma),
        total: gb(e.disco.total, idioma),
      }),
      estado,
      acao: estado === 'ok' ? null : { id: 'liberar-disco', rotulo: t('Free up space') },
    })
  } else {
    linhas.push({
      id: 'disco',
      titulo: t('Disk space'),
      detalhe: t('Could not measure'),
      estado: 'atencao',
      acao: null,
    })
  }

  for (const m of e.maquinas) {
    const mv = m.sistema?.versao
    const defasada = !!mv && comparaVersao(mv, e.versao) !== 0
    const estado: EstadoSaude =
      m.estado === 'error' ? 'problema' : m.estado !== 'connected' || defasada ? 'atencao' : 'ok'
    linhas.push({
      id: `maquina:${m.id}`,
      titulo: m.nome,
      detalhe:
        m.estado === 'error'
          ? m.erro
            ? t('With error: {error}', { error: m.erro })
            : t('With error')
          : m.estado !== 'connected'
            ? t('Disconnected')
            : `${mv ? t('Connected, version {version}', { version: mv }) : t('Connected')}${defasada ? ` ${t('(different from the server)')}` : ''}`,
      estado,
      acao:
        estado === 'ok'
          ? null
          : {
              id: defasada ? 'atualizar' : 'ver-maquina',
              rotulo: defasada ? t('Update') : t('View machine'),
            },
    })
  }

  return { geradoEm: e.agora, estado: pior(linhas), linhas }
}

export const saudeDoWorkspace = (
  db: Banco,
  cfg: Config,
  disco: typeof lerDisco | undefined,
  ws: Workspace,
  idioma: Idioma = 'en',
): SaudeServidor =>
  montaSaude(
    {
      versao: VERSAO,
      canal: cfg.CANAL,
      publicUrl: cfg.PUBLIC_URL,
      versaoRegistrada: db.estadoServidor<EstadoVersao>('versao')?.valor ?? null,
      copia: db.estadoServidor<UltimaCopia>('copia')?.valor ?? null,
      disco: disco?.(cfg.DATA_DIR) ?? null,
      maquinas: db.maquinas(ws.id),
      agora: Date.now(),
    },
    idioma,
  )
