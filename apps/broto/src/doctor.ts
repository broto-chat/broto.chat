import { accessSync, constants, existsSync, statSync } from 'node:fs'
import { t } from './i18n'

export type Checagem = { ok: boolean; texto: string }

type Options = {
  versao: string
  dados: string
  servidor: string
  busca?: typeof fetch
}

export async function diagnostico({ versao, dados, servidor, busca = fetch }: Options): Promise<Checagem[]> {
  const r: Checagem[] = [{ ok: true, texto: t('doctor.version', { versao }) }]

  if (!existsSync(dados)) {
    r.push({ ok: false, texto: t('doctor.noDataDir', { dados }) })
  } else if (!statSync(dados).isDirectory()) {
    r.push({ ok: false, texto: t('doctor.notDir', { dados }) })
  } else {
    try {
      accessSync(dados, constants.R_OK | constants.W_OK)
      r.push({ ok: true, texto: t('doctor.dataOk', { dados }) })
    } catch {
      r.push({ ok: false, texto: t('doctor.dataDenied', { dados }) })
    }
  }

  const base = servidor.replace(/\/+$/, '')
  const request = (path: string) => busca(`${base}${path}`, { signal: AbortSignal.timeout(5000) })

  let health: { ok?: boolean; app?: string; versao?: string; publico?: string } | undefined
  try {
    const res = await request('/api/health')
    if (!res.ok) r.push({ ok: false, texto: t('doctor.healthStatus', { status: res.status }) })
    else {
      health = (await res.json()) as typeof health
      if (health?.ok && health.app === 'broto.chat') {
        r.push({ ok: true, texto: t('doctor.serverUp', { base, versao: health.versao ?? '?' }) })
        if (health.publico)
          r.push({ ok: true, texto: t('doctor.publicAddress', { publico: health.publico }) })
        else r.push({ ok: false, texto: t('doctor.noPublicField') })
        if (health.versao && health.versao !== versao) {
          r.push({
            ok: false,
            texto: t('doctor.versionDiffers', { servidor: health.versao, comando: versao }),
          })
        }
      } else r.push({ ok: false, texto: t('doctor.notBroto', { base }) })
    }
  } catch {
    r.push({ ok: false, texto: t('doctor.serverDown', { base }) })
  }

  if (health) {
    try {
      const res = await request('/api/mcp/bridge')
      if (res.status === 404) r.push({ ok: false, texto: t('doctor.bridge404') })
      else r.push({ ok: true, texto: t('doctor.bridgeOk', { status: res.status }) })
    } catch {
      r.push({ ok: false, texto: t('doctor.bridgeSilent') })
    }
  }
  return r
}
