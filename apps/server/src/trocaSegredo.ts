import {
  accessSync,
  chmodSync,
  chownSync,
  constants,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import { Banco } from '@broto/db'
import { criaCifra } from './cifra'

export type RelatorioTroca = {
  copia: string
  cofre: number
  segredos: number
  doisFatores: number
  guardadoEm: string
}

export class ErroTroca extends Error {}

const MINIMO_DE_CARACTERES = 32
const ESPERA_POR_OUTRO_ESCRITOR_MS = 300

export function geraSegredo() {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')
}

type Linha = { chave: string; valor: string }

function leValoresCifrados(db: Banco) {
  const q = (sql: string) => db.sql.query(sql).all() as Array<Record<string, string>>
  return {
    cofre: q('SELECT id AS a, valor AS v FROM cofre ORDER BY id'),
    segredos: q('SELECT workspace_id AS a, nome AS b, valor AS v FROM segredos ORDER BY workspace_id, nome'),
    pessoas: q("SELECT id AS a, totp AS v FROM pessoas WHERE totp IS NOT NULL AND totp != '' ORDER BY id"),
  }
}

function gravaSegredoEm(arquivo: string, valor: string, como?: { mode: number; uid: number; gid: number }) {
  mkdirSync(dirname(arquivo), { recursive: true })
  const tmp = `${arquivo}.tmp`
  try {
    writeFileSync(tmp, `${valor}\n`, { mode: 0o600 })
    chmodSync(tmp, como?.mode ?? 0o600)
    if (como && process.getuid?.() === 0) chownSync(tmp, como.uid, como.gid)
    renameSync(tmp, arquivo)
  } finally {
    rmSync(tmp, { force: true })
  }
}

const LINHA_SEGREDO = /^(\s*(?:export\s+)?BROTO_SECRET\s*=).*$/

function conferePodeGravarAmbiente(arquivo: string, segredoAntigo: string) {
  const texto = readFileSync(arquivo, 'utf8')
  const achou = texto.split('\n').some((l) => LINHA_SEGREDO.test(l))
  if (!achou && texto.includes(segredoAntigo))
    throw new ErroTroca(
      'O segredo atual aparece no arquivo de ambiente fora de uma linha BROTO_SECRET=. Nada foi trocado.',
    )
  try {
    accessSync(arquivo, constants.R_OK | constants.W_OK)
    accessSync(dirname(arquivo), constants.W_OK)
    const tmp = `${arquivo}.tmp`
    writeFileSync(tmp, '', { mode: 0o600 })
    rmSync(tmp, { force: true })
  } catch {
    throw new ErroTroca(`Não consigo gravar em ${arquivo} (ou na pasta dele). Nada foi trocado.`)
  }
}

function gravaNoAmbiente(arquivo: string, valor: string) {
  const antigo = readFileSync(arquivo, 'utf8')
  const st = statSync(arquivo)
  let achou = false
  const linhas = antigo.split('\n').map((l) => {
    const m = LINHA_SEGREDO.exec(l)
    if (!m) return l
    achou = true
    return `${m[1]}${valor}`
  })
  if (!achou) linhas.push(`BROTO_SECRET=${valor}`)
  gravaSegredoEm(arquivo, linhas.join('\n').replace(/\n$/, ''), {
    mode: st.mode & 0o777,
    uid: st.uid,
    gid: st.gid,
  })
}

export async function trocaSegredo(o: {
  dataDir: string
  segredoAntigo: string
  segredoNovo: string
  ambiente?: string
  agora?: () => Date
}): Promise<RelatorioTroca> {
  if (o.segredoNovo.length < MINIMO_DE_CARACTERES)
    throw new ErroTroca(`O segredo novo precisa ter pelo menos ${MINIMO_DE_CARACTERES} caracteres.`)
  if (o.segredoNovo === o.segredoAntigo) throw new ErroTroca('O segredo novo é igual ao atual.')
  const arquivoBanco = join(o.dataDir, 'broto.db')
  if (!existsSync(arquivoBanco)) throw new ErroTroca(`Banco não encontrado em ${o.dataDir}.`)
  if (o.ambiente && !existsSync(o.ambiente))
    throw new ErroTroca(`Arquivo de ambiente não encontrado: ${o.ambiente}`)
  if (o.ambiente) conferePodeGravarAmbiente(o.ambiente, o.segredoAntigo)

  const antiga = await criaCifra(o.segredoAntigo)
  const nova = await criaCifra(o.segredoNovo)
  const db = new Banco(arquivoBanco)
  db.sql.exec(`PRAGMA busy_timeout = ${ESPERA_POR_OUTRO_ESCRITOR_MS}`)
  const reserva = join(o.dataDir, 'segredo.novo')
  let emTransacao = false
  try {
    const ts = (o.agora?.() ?? new Date()).toISOString().replace(/[:.]/g, '-')
    const pastaCopias = join(o.dataDir, 'copias')
    mkdirSync(pastaCopias, { recursive: true, mode: 0o700 })
    const copia = join(pastaCopias, `pre-troca-segredo-${ts}.db`)
    db.copia(copia)
    chmodSync(copia, 0o600)

    try {
      db.sql.exec('BEGIN IMMEDIATE')
      emTransacao = true
    } catch {
      throw new ErroTroca('O banco está em uso por outro processo. Pare o servidor. Nada foi trocado.')
    }

    const p = leValoresCifrados(db)
    const abre = async (v: string) => {
      try {
        return await antiga.decifra(v)
      } catch {
        throw new ErroTroca(
          'Um valor guardado não abriu com o segredo atual. Nada foi trocado. Confira se é o segredo certo.',
        )
      }
    }
    const cofre: Linha[] = []
    for (const l of p.cofre) cofre.push({ chave: l.a as string, valor: await abre(l.v as string) })
    const segredos: Array<Linha & { ws: string }> = []
    for (const l of p.segredos)
      segredos.push({ ws: l.a as string, chave: l.b as string, valor: await abre(l.v as string) })
    const pessoas: Linha[] = []
    for (const l of p.pessoas) pessoas.push({ chave: l.a as string, valor: await abre(l.v as string) })

    const cCofre = await Promise.all(cofre.map(async (l) => [l.chave, await nova.cifra(l.valor)] as const))
    const cSeg = await Promise.all(
      segredos.map(async (l) => [l.ws, l.chave, await nova.cifra(l.valor)] as const),
    )
    const cPes = await Promise.all(pessoas.map(async (l) => [l.chave, await nova.cifra(l.valor)] as const))
    gravaSegredoEm(reserva, o.segredoNovo)
    const confere = async (linhas: Array<Record<string, string>>, antes: Linha[]) => {
      if (linhas.length !== antes.length)
        throw new ErroTroca('A conferência achou outra quantidade de valores.')
      for (let i = 0; i < linhas.length; i++) {
        const lido = await nova.decifra(linhas[i]?.v as string).catch(() => null)
        if (lido !== antes[i]?.valor)
          throw new ErroTroca(
            'A conferência falhou: um valor não abriu com o segredo novo. Nada foi trocado.',
          )
      }
    }
    try {
      for (const [id, v] of cCofre) db.sql.query('UPDATE cofre SET valor = ? WHERE id = ?').run(v, id)
      for (const [ws, nome, v] of cSeg)
        db.sql.query('UPDATE segredos SET valor = ? WHERE workspace_id = ? AND nome = ?').run(v, ws, nome)
      for (const [id, v] of cPes) db.sql.query('UPDATE pessoas SET totp = ? WHERE id = ?').run(v, id)
      const depois = leValoresCifrados(db)
      await confere(depois.cofre, cofre)
      await confere(depois.segredos, segredos)
      await confere(depois.pessoas, pessoas)
      db.sql.exec('COMMIT')
      emTransacao = false
    } catch (e) {
      if (emTransacao) db.sql.exec('ROLLBACK')
      emTransacao = false
      rmSync(reserva, { force: true })
      throw e
    }

    let guardadoEm: string
    try {
      if (o.ambiente) {
        gravaNoAmbiente(o.ambiente, o.segredoNovo)
        guardadoEm = o.ambiente
      } else {
        guardadoEm = join(o.dataDir, 'segredo')
        gravaSegredoEm(guardadoEm, o.segredoNovo)
      }
    } catch {
      throw new ErroTroca(
        `A troca foi feita, mas não consegui gravar o segredo novo. Ele está em ${reserva}.`,
      )
    }
    rmSync(reserva, { force: true })
    return {
      copia,
      cofre: cofre.length,
      segredos: segredos.length,
      doisFatores: pessoas.length,
      guardadoEm,
    }
  } finally {
    if (emTransacao) {
      try {
        db.sql.exec('ROLLBACK')
      } catch {}
      rmSync(reserva, { force: true })
    }
    db.fecha()
  }
}
