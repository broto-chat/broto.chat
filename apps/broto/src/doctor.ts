import { accessSync, constants, existsSync, statSync } from 'node:fs'
import { t } from './i18n'

export type Checagem = { ok: boolean; texto: string }

type Opcoes = {
  versao: string
  dados: string
  servidor: string
  busca?: typeof fetch
}

export async function diagnostico({ versao, dados, servidor, busca = fetch }: Opcoes): Promise<Checagem[]> {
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
  const pede = (caminho: string) => busca(`${base}${caminho}`, { signal: AbortSignal.timeout(5000) })

  let saude: { ok?: boolean; app?: string; versao?: string; publico?: string } | undefined
  try {
    const res = await pede('/api/health')
    if (!res.ok) r.push({ ok: false, texto: t('doctor.healthStatus', { status: res.status }) })
    else {
      saude = (await res.json()) as typeof saude
      if (saude?.ok && saude.app === 'broto.chat') {
        r.push({ ok: true, texto: t('doctor.serverUp', { base, versao: saude.versao ?? '?' }) })
        if (saude.publico) r.push({ ok: true, texto: t('doctor.publicAddress', { publico: saude.publico }) })
        else r.push({ ok: false, texto: t('doctor.noPublicField') })
        if (saude.versao && saude.versao !== versao) {
          r.push({
            ok: false,
            texto: t('doctor.versionDiffers', { servidor: saude.versao, comando: versao }),
          })
        }
      } else r.push({ ok: false, texto: t('doctor.notBroto', { base }) })
    }
  } catch {
    r.push({ ok: false, texto: t('doctor.serverDown', { base }) })
  }

  if (saude) {
    try {
      const res = await pede('/api/mcp/bridge')
      if (res.status === 404) r.push({ ok: false, texto: t('doctor.bridge404') })
      else r.push({ ok: true, texto: t('doctor.bridgeOk', { status: res.status }) })
    } catch {
      r.push({ ok: false, texto: t('doctor.bridgeSilent') })
    }
  }
  return r
}
