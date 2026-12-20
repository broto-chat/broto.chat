import { MODELOS_REUNIAO, type ModeloReuniao, type Reuniao, type TrechoReuniao } from '@broto/tipos'
import { tiraEco } from './transcricaoDaReuniao'

export const marcaDeTempo = (ms: number) => {
  const s = Math.floor(ms / 1000)
  const h = Math.floor(s / 3600)
  const mm = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, '0')
  const ss = String(s % 60).padStart(2, '0')
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

export const tituloPadrao = (inicio: number, fuso?: string) =>
  `Reunião de ${new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    ...(fuso ? { timeZone: fuso } : {}),
  }).format(inicio)}`

export const cruzam = (a: Pick<TrechoReuniao, 'inicioMs' | 'fimMs'>, b: typeof a, folgaMs = 1500) =>
  !(a.fimMs + folgaMs < b.inicioMs || b.fimMs + folgaMs < a.inicioMs)

export function ehEco(
  microfone: Pick<TrechoReuniao, 'inicioMs' | 'fimMs' | 'texto'>,
  sistema: typeof microfone,
) {
  return cruzam(microfone, sistema) && tiraEco(microfone.texto, sistema.texto) === null
}

export function transcricaoEmTexto(trechos: TrechoReuniao[], nome: string): string {
  const linhas: string[] = []
  let ultimo: { quem: string; texto: string[]; em: number } | null = null
  const fecha = () => {
    if (ultimo) linhas.push(`[${marcaDeTempo(ultimo.em)}] ${ultimo.quem}: ${ultimo.texto.join(' ')}`)
  }
  for (const t of [...trechos].sort((a, b) => a.inicioMs - b.inicioMs)) {
    const quem = t.quem === 'eu' ? nome : 'Outros'
    if (ultimo && ultimo.quem === quem) ultimo.texto.push(t.texto.trim())
    else {
      fecha()
      ultimo = { quem, texto: [t.texto.trim()], em: t.inicioMs }
    }
  }
  fecha()
  return linhas.join('\n')
}

export function sistemaDoResumo(modelo: ModeloReuniao = 'geral'): string {
  const m =
    MODELOS_REUNIAO.find((x) => x.id === modelo) ?? (MODELOS_REUNIAO[0] as (typeof MODELOS_REUNIAO)[number])
  return `Você escreve as notas finais de uma reunião, em português do Brasil, a partir das notas que a pessoa tomou e da transcrição.

Regras:
- As notas da pessoa são o esqueleto: mantenha o que ela anotou, com as palavras dela sempre que der, completando com o que a transcrição mostra. O que ela anotou importa mais do que o resto.
- Quando vierem "Notas de antes da reunião" (pauta, resumo de antes), o foco é o que mudou: o que a pessoa escreveu durante a reunião e o que foi dito. A pauta não vira nota por si.
- Cada "### " que a pessoa escreveu é um assunto que fica, com esse nome, mesmo que pouco tenha sido dito. O que ela pôs em **negrito** é importante: não some.
- Os "Nomes certos" (o time, clientes, produtos) estão escritos do jeito certo: use assim, e corrija na nota o que a transcrição ouviu parecido.
- Na transcrição, "Outros" é o som da chamada: pode ser mais de uma pessoa. Quando os participantes forem conhecidos e der para saber quem falou pelo contexto, use o nome; na dúvida, não invente.
- Seja fiel: nada que não esteja nas notas ou na transcrição. Números, datas e nomes exatamente como foram ditos.
- Escreva em markdown, curto e direto: tópicos com "- " e, para detalhes, "  - " embaixo.
- Comece com uma linha de abertura com o assunto da reunião (sem título antes dela). Depois, nesta ordem: ${m.secoes}.
- Seção sem conteúdo não aparece.
- Próximos passos sempre como "- [ ] Responsável: ação (prazo, se dito)"; sem responsável claro, só a ação.
- Termine cada tópico que veio da transcrição com o momento em que foi dito, entre colchetes, como [12:30] (o da linha da transcrição; um só por tópico). Tópico que veio só das notas da pessoa não leva.
- Não repita a transcrição, não escreva conclusão nem despedida.
- Na última linha, escreva "Título: " e um título curto (até 6 palavras) para a reunião.`
}

export const SISTEMA_PERGUNTA_REUNIAO = `Você responde perguntas sobre reuniões, em português do Brasil, só com o que está nas notas, nos resumos e nas transcrições que vêm junto.

Regras:
- Curto e direto, em markdown. Tópicos quando a resposta for uma lista.
- Quando ajudar a conferir, diga de que reunião veio e, se for da transcrição, o momento entre colchetes, como [12:30].
- Se a resposta não estiver no material, diga que não aparece nas reuniões. Não invente.
- Pedidos de texto (e-mail de retorno, mensagem para o time, plano) vêm prontos para copiar, sem comentário antes ou depois.`

export function materialDaReuniao(r: Reuniao, trechos: TrechoReuniao[], nome: string): string {
  return [pedidoDeResumo(r, trechos, nome), '', '## Resumo', r.resumo?.trim() || '(sem resumo)'].join('\n')
}

export function materialDeVarias(rs: Reuniao[]): string {
  return rs
    .map((r) =>
      [
        `# ${r.titulo} (${new Date(r.inicio).toISOString().slice(0, 10)})`,
        r.resumo?.trim() || r.notas.trim() || '(sem resumo nem notas)',
      ].join('\n'),
    )
    .join('\n\n')
    .slice(0, 60_000)
}

export function pedidoDePergunta(
  material: string,
  historico: { pergunta: string; resposta: string }[],
  pergunta: string,
) {
  const antes = historico
    .slice(-4)
    .map((h) => `Pergunta: ${h.pergunta}\nResposta: ${h.resposta}`)
    .join('\n\n')
  return [
    material,
    ...(antes ? ['', '## Perguntas anteriores', antes] : []),
    '',
    '## Pergunta',
    pergunta,
  ].join('\n')
}

export function pedidoDeResumo(
  r: Reuniao,
  trechos: TrechoReuniao[],
  nome: string,
  dicionario: string[] = [],
): string {
  const partes = [`Reunião: ${r.titulo}`, `Quem gravou: ${nome}`]
  if (dicionario.length) partes.push(`Nomes certos: ${dicionario.slice(0, 100).join(', ')}`)
  if (r.evento?.participantes.length)
    partes.push(
      `Participantes convidados: ${r.evento.participantes.map((p) => (p.nome ? `${p.nome} <${p.email}>` : p.email)).join(', ')}`,
    )
  if (r.fim) partes.push(`Duração: ${marcaDeTempo(r.fim - r.inicio)}`)
  const antes = r.notasInicio?.trim() ?? ''
  if (antes) partes.push('', '## Notas de antes da reunião', antes)
  const durante = antes && r.notas.startsWith(antes) ? r.notas.slice(antes.length).trim() : r.notas.trim()
  partes.push(
    '',
    antes ? '## Notas da pessoa durante a reunião' : '## Notas da pessoa',
    durante || '(nenhuma)',
  )
  partes.push('', '## Transcrição', transcricaoEmTexto(trechos, nome) || '(vazia)')
  return partes.join('\n')
}

export function separaTitulo(texto: string): { resumo: string; titulo: string | null } {
  const linhas = texto.trim().split('\n')
  const ultima = linhas[linhas.length - 1]?.trim() ?? ''
  const m = ultima.match(/^\**t[íi]tulo\**:\**\s*\**(.+?)\**$/i)
  if (!m?.[1]) return { resumo: texto.trim(), titulo: null }
  return {
    resumo: linhas.slice(0, -1).join('\n').trim(),
    titulo:
      m[1]
        .replace(/^["“]|["”]$/g, '')
        .trim()
        .slice(0, 120) || null,
  }
}

export function resumoSemIa(r: Reuniao, trechos: TrechoReuniao[], nome: string): string {
  const partes: string[] = []
  if (r.notas.trim()) partes.push('### Suas notas', r.notas.trim())
  const falas = transcricaoEmTexto(trechos, nome).split('\n').filter(Boolean)
  if (falas.length)
    partes.push(
      '### O que foi dito',
      ...falas.slice(0, 8).map((l) => `- ${l.replace(/^\[[\d:]+\] /, '')}`),
      ...(falas.length > 8 ? [`- e mais ${falas.length - 8} falas na transcrição`] : []),
    )
  partes.push(
    '',
    '_Resumo sem IA: ligue um provedor em Ajustes › IA e uso para as decisões e os próximos passos._',
  )
  return partes.join('\n')
}

const MARCA_NO_FIM = /\s*\[(\d{1,2}:\d{2}(?::\d{2})?)\]\s*$/

export function extraiAcoes(
  resumo: string,
): { texto: string; dono: string | null; prazo: string | null; feita: boolean }[] {
  const acoes: { texto: string; dono: string | null; prazo: string | null; feita: boolean }[] = []
  for (const linha of resumo.split('\n')) {
    const m = linha.match(/^\s*[-*]\s+\[( |x|X)\]\s+(.+)$/)
    if (!m?.[2]) continue
    let corpo = m[2].replace(MARCA_NO_FIM, '').replace(/\*\*/g, '').trim()
    let prazo: string | null = null
    const p = corpo.match(/\s*\(([^()]{1,60})\)\s*$/)
    if (p?.[1]) {
      prazo = p[1].trim()
      corpo = corpo.slice(0, p.index).trim()
    }
    let dono: string | null = null
    const d = corpo.match(/^([^:]{1,40}):\s+(.+)$/)
    if (d?.[1] && d[2]) {
      dono = d[1].trim()
      corpo = d[2].trim()
    }
    if (corpo) acoes.push({ texto: corpo, dono, prazo, feita: m[1] !== ' ' })
  }
  return acoes
}

export function marcaAcaoNoResumo(resumo: string, texto: string, feita: boolean): string {
  let feito = false
  return resumo
    .split('\n')
    .map((linha) => {
      if (feito) return linha
      const m = linha.match(/^(\s*[-*]\s+)\[( |x|X)\](\s+.+)$/)
      if (!m?.[3] || !m[3].includes(texto)) return linha
      feito = true
      return `${m[1]}[${feita ? 'x' : ' '}]${m[3]}`
    })
    .join('\n')
}

export function corrigeNome(texto: string, de: string, para: string): string {
  const esc = de.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  if (!esc) return texto
  return texto.replace(new RegExp(`(?<![\\p{L}\\p{N}])${esc}(?![\\p{L}\\p{N}])`, 'giu'), para)
}

export const SISTEMA_ANTES_DA_REUNIAO = `Você prepara um resumo de 20 segundos para alguém que vai entrar numa reunião, em português do Brasil, a partir das notas das reuniões anteriores com as mesmas pessoas ou do mesmo assunto.

Responda só com JSON, assim: {"abertura": "...", "pontos": ["...", "...", "..."]}
- "abertura": uma frase com a coisa mais importante para lembrar agora.
- "pontos": até três, cada um um compromisso em aberto, uma decisão que vale, ou algo para perguntar ou ouvir.
- Nada que não esteja nas notas. Não diga por que a reunião existe nem repita título, hora ou participantes.`

export function pedidoAntesDaReuniao(titulo: string, anteriores: Reuniao[]): string {
  return [
    `Reunião que vai começar: ${titulo}`,
    '',
    ...anteriores.map((r) =>
      [
        `# ${r.titulo} (${new Date(r.inicio).toISOString().slice(0, 10)})`,
        (r.resumo || r.notas).trim().slice(0, 4000),
      ].join('\n'),
    ),
  ].join('\n')
}

export function leResumoAntes(texto: string): { abertura: string; pontos: string[] } | null {
  const m = texto.match(/\{[\s\S]*\}/)
  if (!m) return null
  try {
    const o = JSON.parse(m[0]) as { abertura?: unknown; pontos?: unknown }
    const abertura = typeof o.abertura === 'string' ? o.abertura.trim().slice(0, 300) : ''
    const pontos = Array.isArray(o.pontos)
      ? o.pontos
          .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
          .map((p) => p.trim().slice(0, 300))
          .slice(0, 3)
      : []
    return abertura ? { abertura, pontos } : null
  } catch {
    return null
  }
}

export const notasDoResumoAntes = (r: { abertura: string; pontos: string[] }) =>
  ['### Antes da reunião', `- ${r.abertura}`, ...r.pontos.map((p) => `- ${p}`), ''].join('\n')

export const SISTEMA_MUDA_NOTAS = `Você reescreve as notas de uma reunião a pedido da pessoa, em português do Brasil, em markdown no mesmo formato.

Regras:
- Mantenha toda decisão, responsável, prazo, número, nome e pergunta em aberto. Não invente nada que não esteja nas notas ou na transcrição.
- Mantenha os "### " da pessoa, os "- [ ]" e os momentos entre colchetes, como [12:30].
- Responda só com as notas novas, sem comentário antes ou depois.`
