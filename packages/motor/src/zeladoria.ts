import type { EstadoExecucao, Execucao, Tarefa, TipoAchado } from '@broto/tipos'

const HORA = 60 * 60_000
const DIA = 24 * HORA

export const ZELAR_A_CADA_MS = 30 * 60_000
export const PARADA_APOS_MS = 6 * HORA
export const REVISAO_ESQUECIDA_MS = 3 * DIA
export const A_FAZER_ESQUECIDA_MS = 14 * DIA
export const PRAZO_DO_AGENTE_MS = DIA
export const COPIA_ESPERA_MS = DIA
export const COPIA_SOLTA_MS = 7 * DIA
export const ADIAMENTO_MS = 14 * DIA
export const FOLGA_CONTINUAR_MS = 3 * DIA
export const CUTUCADAS_POR_VOLTA = 2

const VIVAS: EstadoExecucao[] = ['na_fila', 'rodando', 'esperando']

export const ROTEIRO_COPIAS = [
  'for r in compartilhada/repos/*/ compartilhada/repos/*/*/; do [ -d "$r.git" ] && git -C "$r" worktree prune 2>/dev/null; done',
  '[ -d trabalhos ] || exit 0',
  'for d in trabalhos/*/; do',
  '  [ -d "$d" ] || continue',
  '  d=${d%/}',
  '  kb=$(du -sk "$d" 2>/dev/null | cut -f1)',
  '  if [ ! -e "$d/.git" ]; then printf "SOLTA\\t%s\\t%s\\n" "$d" "${kb:-0}"; continue; fi',
  '  sujos=$(git --no-optional-locks -C "$d" status --porcelain 2>/dev/null | wc -l | tr -d " ")',
  '  sempush=$(git -C "$d" rev-list --count HEAD --not --remotes 2>/dev/null || echo 1)',
  '  quando=$(git -C "$d" log -1 --format=%ct 2>/dev/null || echo 0)',
  '  ramo=$(git -C "$d" rev-parse --abbrev-ref HEAD 2>/dev/null)',
  '  printf "COPIA\\t%s\\t%s\\t%s\\t%s\\t%s\\t%s\\n" "$d" "${sujos:-1}" "${sempush:-1}" "${quando:-0}" "${kb:-0}" "$ramo"',
  'done',
].join('\n')

const PASTA_DE_COPIA = /^trabalhos\/[A-Za-z0-9][A-Za-z0-9._-]*$/

export interface CopiaNaPasta {
  pasta: string
  git: boolean
  sujos: number
  semPush: number
  commitEm: number
  kb: number
  ramo: string
}

const inteiro = (v: string | undefined, padrao: number) => {
  const n = Number.parseInt(v ?? '', 10)
  return Number.isFinite(n) && n >= 0 ? n : padrao
}

export function leCopias(saida: string): CopiaNaPasta[] {
  const copias: CopiaNaPasta[] = []
  for (const linha of saida.split('\n')) {
    const [tipo, pasta = '', ...resto] = linha.trim().split('\t')
    if (!PASTA_DE_COPIA.test(pasta) || pasta.includes('..')) continue
    if (tipo === 'SOLTA')
      copias.push({
        pasta,
        git: false,
        sujos: 0,
        semPush: 0,
        commitEm: 0,
        kb: inteiro(resto[0], 0),
        ramo: '',
      })
    else if (tipo === 'COPIA')
      copias.push({
        pasta,
        git: true,
        sujos: inteiro(resto[0], 1),
        semPush: inteiro(resto[1], 1),
        commitEm: inteiro(resto[2], 0) * 1000,
        kb: inteiro(resto[3], 0),
        ramo: resto[4] ?? '',
      })
  }
  return copias
}

export const prefixoDaCopia = (pasta: string) => pasta.slice('trabalhos/'.length).split('-')[0] ?? ''

export type DestinoCopia = 'manter' | 'remover' | 'guardar' | 'pendente'

export function destinoDaCopia(
  c: CopiaNaPasta,
  exec: Pick<Execucao, 'estado' | 'atualizadoEm'> | null,
  tarefa: Pick<Tarefa, 'estado' | 'arquivada'> | null,
  agora: number,
): DestinoCopia {
  if (exec && VIVAS.includes(exec.estado)) return 'manter'
  if (tarefa && !tarefa.arquivada && tarefa.estado !== 'feita') return 'manter'
  const parada = exec ? agora - exec.atualizadoEm >= COPIA_ESPERA_MS : agora - c.commitEm >= COPIA_SOLTA_MS
  if (!parada) return 'manter'
  if (!c.git) return 'pendente'
  if (c.sujos === 0 && c.semPush === 0) return 'remover'
  return tarefa ? 'guardar' : 'pendente'
}

export const comandoRemover = (pasta: string) =>
  `comum="$(git -C '${pasta}' rev-parse --path-format=absolute --git-common-dir)" && git -C "$comum/.." worktree remove "$PWD/${pasta}" && git -C "$comum/.." worktree prune`

export const comandoGuardarERemover = (pasta: string) =>
  `git -C '${pasta}' add -A && { git -C '${pasta}' diff --cached --quiet || git -C '${pasta}' -c user.name=broto -c user.email=zeladoria@broto.chat commit -q --no-verify -m 'wip: guardado pela zeladoria'; } && ${comandoRemover(pasta).replace('worktree remove', 'worktree remove --force')}`

export interface TarefaComProblema {
  tipo: Extract<TipoAchado, 'tarefa_parada' | 'tarefa_esquecida'>
  motivo: string
}

const tempo = (ms: number) => {
  const h = Math.round(ms / HORA)
  if (h < 48) return `${h} hour${h === 1 ? '' : 's'}`
  return `${Math.round(ms / DIA)} days`
}

export function problemaDaTarefa(
  t: Pick<Tarefa, 'estado' | 'arquivada' | 'agenteId' | 'atualizadoEm' | 'progresso' | 'plano'>,
  execucoes: Pick<Execucao, 'estado' | 'atualizadoEm' | 'erro'>[],
  agora: number,
): TarefaComProblema | null {
  if (t.arquivada || t.estado === 'feita') return null
  if (execucoes.some((e) => VIVAS.includes(e.estado))) return null
  const ultima = execucoes[0]
  const mexida = Math.max(t.atualizadoEm, ultima?.atualizadoEm ?? 0)
  const parada = agora - mexida
  if (t.estado === 'revisao')
    return parada >= REVISAO_ESQUECIDA_MS
      ? { tipo: 'tarefa_esquecida', motivo: `has been in review for ${tempo(parada)} and nobody looked` }
      : null
  if (!t.agenteId) return null
  if (t.estado === 'a_fazer')
    return parada >= A_FAZER_ESQUECIDA_MS
      ? { tipo: 'tarefa_esquecida', motivo: `has been assigned for ${tempo(parada)} and has not started` }
      : null
  if (parada < PARADA_APOS_MS) return null
  const abertos = t.plano.filter((i) => !i.feito).length
  const porque = !ultima
    ? 'no work ran on it'
    : ultima.estado === 'falhou'
      ? `the last run failed${ultima.erro ? ` (${ultima.erro.slice(0, 120)})` : ''}`
      : ultima.estado === 'parada'
        ? 'the last run was stopped'
        : 'the last run ended without closing the task'
  return {
    tipo: 'tarefa_parada',
    motivo: `has been in progress for ${tempo(parada)} with no work running: ${porque}${
      abertos ? `, with ${abertos} open ${abertos === 1 ? 'item' : 'items'} in the plan` : ''
    }`,
  }
}

export function recadoTarefa(t: Pick<Tarefa, 'numero' | 'titulo' | 'progresso'>, motivo: string) {
  const ultimo = t.progresso.at(-1)?.texto
  return [
    `The housekeeper saw that task #${t.numero} (${t.titulo}) ${motivo}.`,
    ultimo ? `The last journal entry was: ${ultimo.slice(0, 400)}` : '',
    'Resume and finish. If it no longer makes sense (it was replaced, changed course or depends on someone), say why in a task comment and move it to review.',
    'If nothing changes in a day, the question goes to a person to decide.',
  ]
    .filter(Boolean)
    .join('\n')
}

export function recadoCopia(c: Pick<CopiaNaPasta, 'pasta' | 'sujos' | 'semPush' | 'git' | 'ramo'>) {
  const oQue = !c.git
    ? 'is a loose folder (no longer a git copy)'
    : [
        c.sujos ? `${c.sujos} file(s) without commit` : '',
        c.semPush ? `${c.semPush} commit(s) without push` : '',
      ]
        .filter(Boolean)
        .join(' and ')
  return [
    `The housekeeper found the copy ${c.pasta}${c.ramo ? ` (branch ${c.ramo})` : ''} of a job that already ended, which ${oQue}.`,
    'If the work is worth keeping, commit and push (or open the PR) and then remove with remover_copia. If not, remove with remover_copia and forcar.',
    'If nothing changes in a day, the question goes to a person to decide.',
  ].join('\n')
}

export function pedidoAoZelador(achadoId: string, pergunta: string, opcoes: readonly { texto: string }[]) {
  return [
    `Housekeeping finding ${achadoId}.`,
    `Use perguntar once, with the question: "${pergunta}", the options ${JSON.stringify(opcoes.map((o) => o.texto))} and another one set to false.`,
    `When the person answers, call decidir_zeladoria with finding "${achadoId}". Do not decide for them and do not change the option texts.`,
  ].join('\n')
}

export const MEDIR_A_CADA_MS = 6 * HORA
export const ARQUIVADO_HA_MS = 30 * DIA
export const AVISO_DE_DISCO_MS = DIA
export const AVISO_DO_CEREBRO_MS = 7 * DIA
export const MANTER_PASTA_MS = 90 * DIA

export const ROTEIRO_ESPACO = [
  'kb() { du -sk "$@" 2>/dev/null | awk \'{s+=$1} END {print s+0}\'; }',
  't=$(kb trabalhos)',
  'p=$(kb .)',
  'c=$( [ -e compartilhada ] && du -skL compartilhada 2>/dev/null | cut -f1 )',
  'd=$(df -Pk . 2>/dev/null | awk \'NR==2 {print $4 "\\t" $2}\')',
  'printf "ESPACO\\t%s\\t%s\\t%s\\t%s\\n" "${t:-0}" "${p:-0}" "${c:-0}" "${d:-0\t0}"',
].join('\n')

export interface Espaco {
  trabalhosKb: number
  pastaKb: number
  compartilhadaKb: number
  livreKb: number
  totalKb: number
}

export function leEspaco(saida: string): Espaco | null {
  const linha = saida.split('\n').find((l) => l.startsWith('ESPACO\t'))
  if (!linha) return null
  const [, t, p, c, livre, total] = linha.trim().split('\t')
  return {
    trabalhosKb: inteiro(t, 0),
    pastaKb: inteiro(p, 0),
    compartilhadaKb: inteiro(c, 0),
    livreKb: inteiro(livre, 0),
    totalKb: inteiro(total, 0),
  }
}

export const COMANDO_APAGAR_PASTA = 'find . -mindepth 1 -maxdepth 1 ! -name compartilhada -exec rm -rf {} +'

export const ARRUMAR_A_CADA_MS = DIA
export const RESOLVIDO_ESQUECE_MS = 90 * DIA

export const ROTEIRO_ARRUMA = [
  'for r in compartilhada/repos/*/ compartilhada/repos/*/*/; do',
  '  [ -d "$r.git" ] || continue',
  '  r=${r%/}',
  '  vivo=$(find "$r/.git" -maxdepth 1 \\( -name FETCH_HEAD -o -name HEAD -o -name index \\) -mtime -30 2>/dev/null | head -1)',
  '  git -C "$r" worktree prune 2>/dev/null',
  '  base=$(git -C "$r" symbolic-ref -q --short refs/remotes/origin/HEAD || echo origin/main)',
  '  atual=$(git -C "$r" symbolic-ref -q --short HEAD)',
  '  usados=$(git -C "$r" worktree list --porcelain | sed -n "s#^branch refs/heads/##p")',
  '  for b in $(git -C "$r" for-each-ref --format="%(refname:short)" refs/heads); do',
  '    [ "$b" = "$atual" ] && continue',
  '    printf "%s\n" "$usados" | grep -qxF "$b" && continue',
  '    git -C "$r" merge-base --is-ancestor "$b" "$base" 2>/dev/null && git -C "$r" branch -q -D "$b" && printf "RAMO\t%s\t%s\n" "$r" "$b"',
  '  done',
  '  copias=$(git -C "$r" worktree list --porcelain | grep -c "^worktree ")',
  '  sempush=$(git -C "$r" rev-list --count --branches --not --remotes 2>/dev/null || echo 1)',
  '  sujos=$(git --no-optional-locks -C "$r" status --porcelain 2>/dev/null | wc -l | tr -d " ")',
  '  if [ "$copias" = 1 ] && [ "$sempush" = 0 ] && [ "$sujos" = 0 ] && [ -z "$vivo" ]; then',
  '    kb=$(du -sk "$r" 2>/dev/null | cut -f1)',
  '    rm -rf "$r" && printf "CLONE\t%s\t%s\n" "$r" "${kb:-0}" && continue',
  '  fi',
  '  git -C "$r" gc --auto -q 2>/dev/null',
  'done',
  'exit 0',
].join('\n')

export interface Arrumacao {
  ramos: string[]
  clones: { pasta: string; kb: number }[]
}

export function leArrumacao(saida: string): Arrumacao {
  const a: Arrumacao = { ramos: [], clones: [] }
  for (const linha of saida.split('\n')) {
    const [tipo, pasta = '', extra = ''] = linha.trim().split('\t')
    if (!pasta.startsWith('compartilhada/repos/') || pasta.includes('..')) continue
    if (tipo === 'RAMO' && extra) a.ramos.push(`${pasta.slice('compartilhada/repos/'.length)}:${extra}`)
    if (tipo === 'CLONE') a.clones.push({ pasta, kb: inteiro(extra, 0) })
  }
  return a
}
