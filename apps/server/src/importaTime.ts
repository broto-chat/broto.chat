import type { Banco } from '@broto/db'
import { TabelaAnexos } from '@broto/db/anexosDaHabilidade'
import { nomeDeHabilidade, proxima, valida } from '@broto/motor'
import {
  type AcessosDoPacote,
  type Agente,
  type AnexoDaHabilidade,
  aparenciaAutomatica,
  aparenciaValida,
  type Conversa,
  cabe,
  deMarkdown,
  deSkillMd,
  expressaoAutomatica,
  filtraAnexos,
  type Id,
  type ItemDoPlano,
  impressao,
  LIMITES_PACOTE,
  modeloDoSubagente,
  type PacoteDeTime,
  type Provedor,
  semSegredo,
  type TipoDoItem,
  type Workspace,
} from '@broto/tipos'

export interface DepsImportacao {
  db: Banco
  direta: (wsId: Id, pessoaId: Id, agente: Agente) => Conversa
  avisa: (wsId: Id, aviso: never) => void
}

export interface PedidoImportacao {
  pacote: PacoteDeTime
  escolha?: string[] | undefined
  cerebro?: { provedor: Provedor; modelo: string } | undefined
}

const CANAL_DE_TODOS_NOS_OUTROS_APPS = 'general'

const chaveDe = (tipo: TipoDoItem, chave: string) => `${tipo}:${chave}`

function nomeLivre(base: string, usados: Set<string>) {
  const limpo = base.trim().slice(0, 60) || 'Agente'
  if (!usados.has(limpo.toLowerCase())) return limpo
  for (let i = 2; ; i++) {
    const n = `${limpo.slice(0, 56)} ${i}`
    if (!usados.has(n.toLowerCase())) return n
  }
}

interface DadosItem {
  nome?: string
  titulo?: string
  descricao?: string
  instrucao?: string
  funcao?: string
  instrucoes?: string
  impressao?: string
  cor?: string | null
  chapeu?: string | null
  expressao?: string | null
  donos?: string[]
  agentes?: { chave: string; sempre: boolean }[]
  quando?: string
  agente?: string | null
  canal?: string | null
  em?: number
  texto?: string
  acessos?: AcessosDoPacote
  modeloDaOrigem?: string
  anexos?: AnexoDaHabilidade[]
  sempre?: boolean
}

interface Previsto {
  item: ItemDoPlano
  dados: DadosItem
}

export function planeja(deps: DepsImportacao, ws: Workspace, pessoaId: Id, p: PedidoImportacao) {
  return monta(deps, ws, pessoaId, p).map((x) => x.item)
}

function monta(deps: DepsImportacao, ws: Workspace, pessoaId: Id, ped: PedidoImportacao): Previsto[] {
  const { db } = deps
  const p = ped.pacote
  const quer = ped.escolha ? new Set(ped.escolha) : null
  const escolhido = (tipo: TipoDoItem, chave: string) => !quer || quer.has(chaveDe(tipo, chave))
  const ja = db.importados(ws.id, pessoaId, p.origem.app, p.origem.ref)
  const existe = (tipo: TipoDoItem, chave: string, vivo: (id: Id) => boolean) => {
    const r = ja.get(chaveDe(tipo, chave))
    return r && vivo(r.alvoId) ? r : null
  }
  const saida: Previsto[] = []
  const vistos = new Set<string>()
  const repetido = (tipo: TipoDoItem, chave: string) => {
    const k = chaveDe(tipo, chave)
    if (vistos.has(k)) return true
    vistos.add(k)
    return false
  }

  const donosDaHabilidade = new Map<string, string[]>()
  for (const a of p.agentes)
    if (escolhido('agente', a.chave))
      for (const h of a.habilidades) donosDaHabilidade.set(h, [...(donosDaHabilidade.get(h) ?? []), a.chave])
  for (const h of p.habilidades) {
    if (!escolhido('habilidade', h.chave)) continue
    const base: ItemDoPlano = { tipo: 'habilidade', chave: h.chave, rotulo: h.chave, acao: 'criar' }
    if (repetido('habilidade', h.chave)) {
      saida.push({ item: { ...base, acao: 'pular', motivo: 'repetido' }, dados: {} })
      continue
    }
    let lida: ReturnType<typeof deSkillMd>
    try {
      lida = deSkillMd(h.markdown)
    } catch {
      saida.push({ item: { ...base, acao: 'pular', motivo: 'habilidade_invalida' }, dados: {} })
      continue
    }
    const nome = nomeDeHabilidade(lida.nome)
    const limpo = semSegredo(lida.instrucao)
    const anexos = filtraAnexos(h.anexos ?? []).aceitos
    const dados = {
      nome,
      titulo: lida.titulo,
      descricao: lida.descricao,
      instrucao: limpo.texto,
      ...(anexos.length ? { anexos } : {}),
    }
    const item: ItemDoPlano = {
      ...base,
      rotulo: anexos.length ? `/${nome} (+${anexos.length} arquivos)` : `/${nome}`,
      ...(limpo.oculto ? { segredoOculto: true } : {}),
    }
    const antes = existe('habilidade', h.chave, (id) => Boolean(db.habilidade(id)))
    const imp = impressao(dados)
    if (antes) {
      saida.push({
        item: { ...item, acao: antes.impressao === imp ? 'igual' : 'atualizar', alvoId: antes.alvoId },
        dados,
      })
    } else if (db.habilidadePorNome(ws.id, nome, true)) {
      saida.push({ item: { ...item, acao: 'pular', motivo: 'existe' }, dados })
    } else saida.push({ item, dados })
  }

  const usados = new Set(db.agentes(ws.id).map((a) => a.nome.toLowerCase()))
  const agentesQueVem = new Set<string>()
  for (const a of p.agentes) {
    if (!escolhido('agente', a.chave)) continue
    const base: ItemDoPlano = { tipo: 'agente', chave: a.chave, rotulo: a.nome, acao: 'criar' }
    if (repetido('agente', a.chave)) {
      saida.push({ item: { ...base, acao: 'pular', motivo: 'repetido' }, dados: {} })
      continue
    }
    const instr = cabe(a.instrucoes, LIMITES_PACOTE.instrucoes)
    const limpo = semSegredo(instr.texto)
    const funcao = cabe(a.funcao.trim(), 120)
    const cortado = [...(instr.cortou ? ['instruções'] : []), ...(funcao.cortou ? ['função'] : [])]
    const conteudo = {
      funcao: funcao.texto,
      instrucoes: limpo.texto,
      ...(a.acessos && Object.keys(a.acessos).length ? { acessos: a.acessos } : {}),
      ...(a.modelo ? { modeloDaOrigem: a.modelo } : {}),
    }
    const imp = impressao(conteudo)
    const marcas = {
      ...(cortado.length ? { cortado } : {}),
      ...(limpo.oculto ? { segredoOculto: true } : {}),
    }
    const antes = existe('agente', a.chave, (id) => {
      const x = db.agente(id)
      return Boolean(x && !x.arquivado)
    })
    if (antes) {
      const atual = db.agente(antes.alvoId) as Agente
      saida.push({
        item: {
          ...base,
          rotulo: atual.nome,
          acao: antes.impressao === imp ? 'igual' : 'atualizar',
          alvoId: antes.alvoId,
          ...marcas,
        },
        dados: { ...conteudo, impressao: imp },
      })
    } else {
      const nome = nomeLivre(a.nome, usados)
      usados.add(nome.toLowerCase())
      saida.push({
        item: { ...base, ...(nome !== a.nome.trim() ? { renomeado: nome } : {}), ...marcas },
        dados: { ...conteudo, nome, impressao: imp, ...aparenciaValida(a) },
      })
    }
    agentesQueVem.add(a.chave)
  }

  const canaisQueVem = new Set<string>()
  const canaisAqui = db.canais(ws.id)
  for (const c of p.canais) {
    if (!escolhido('canal', c.chave)) continue
    const bruto = c.nome.replace(/^#/, '').trim().toLowerCase().replace(/\s+/g, '-').slice(0, 80) || 'canal'
    const nome = bruto === CANAL_DE_TODOS_NOS_OUTROS_APPS ? 'geral' : bruto
    const base: ItemDoPlano = { tipo: 'canal', chave: c.chave, rotulo: `#${nome}`, acao: 'criar' }
    if (repetido('canal', c.chave)) {
      saida.push({ item: { ...base, acao: 'pular', motivo: 'repetido' }, dados: {} })
      continue
    }
    const agentes = c.agentes.filter((x) => agentesQueVem.has(x.chave))
    const desc = semSegredo(cabe(c.descricao, 500).texto)
    const dados = { nome, descricao: desc.texto, agentes }
    const imp = impressao({ agentes })
    const antes = existe('canal', c.chave, (id) => Boolean(db.conversa(id)))
    const mesmoNome = canaisAqui.find((x) => x.nome.toLowerCase() === nome && !x.arquivada)
    if (antes)
      saida.push({
        item: {
          ...base,
          acao: antes.impressao === imp ? 'igual' : 'atualizar',
          alvoId: antes.alvoId,
          ...(antes.adotado ? { adotado: true } : {}),
        },
        dados: { ...dados, impressao: imp },
      })
    else if (mesmoNome)
      saida.push({
        item: { ...base, acao: 'atualizar', adotado: true, alvoId: mesmoNome.id },
        dados: { ...dados, impressao: imp },
      })
    else if (canaisAqui.some((x) => x.nome.toLowerCase() === nome))
      saida.push({ item: { ...base, acao: 'pular', motivo: 'existe' }, dados })
    else
      saida.push({
        item: { ...base, ...(desc.oculto ? { segredoOculto: true } : {}) },
        dados: { ...dados, impressao: imp },
      })
    if (saida.at(-1)?.item.acao !== 'pular') canaisQueVem.add(c.chave)
  }

  for (const r of p.rotinas) {
    if (!escolhido('rotina', r.chave)) continue
    const base: ItemDoPlano = {
      tipo: 'rotina',
      chave: r.chave,
      rotulo: r.nome,
      acao: 'criar',
      desligada: true,
    }
    if (repetido('rotina', r.chave)) {
      saida.push({ item: { ...base, acao: 'pular', motivo: 'repetido' }, dados: {} })
      continue
    }
    if (!agentesQueVem.has(r.agente)) {
      saida.push({ item: { ...base, acao: 'pular', motivo: 'agente_fora' }, dados: {} })
      continue
    }
    if (r.canal && !canaisQueVem.has(r.canal)) {
      saida.push({ item: { ...base, acao: 'pular', motivo: 'canal_fora' }, dados: {} })
      continue
    }
    const umaVez = r.quando === 'uma vez'
    const quandoEm = umaVez && r.em ? Date.parse(r.em) : Number.NaN
    const agendaOk =
      r.quando === 'webhook' ||
      (umaVez ? quandoEm > Date.now() : r.quando !== '' && valida(r.quando) === null)
    if (!agendaOk) {
      saida.push({ item: { ...base, acao: 'pular', motivo: 'agenda_invalida' }, dados: {} })
      continue
    }
    const instr = cabe(r.instrucao, LIMITES_PACOTE.instrucaoRotina)
    const limpo = semSegredo(instr.texto)
    const nome = r.nome.trim().slice(0, 120) || 'Rotina importada'
    const dados = {
      nome,
      quando: r.quando,
      instrucao: limpo.texto,
      agente: r.agente,
      canal: r.canal,
      ...(umaVez ? { em: quandoEm } : {}),
    }
    const imp = impressao(dados)
    const marcas = {
      ...(instr.cortou ? { cortado: ['instrução'] } : {}),
      ...(limpo.oculto ? { segredoOculto: true } : {}),
    }
    const antes = existe('rotina', r.chave, (id) => Boolean(db.rotina(id)))
    if (antes) {
      const igual = antes.impressao === imp
      saida.push({
        item: {
          ...base,
          rotulo: nome,
          acao: igual ? 'igual' : 'atualizar',
          alvoId: antes.alvoId,
          desligada: !db.rotina(antes.alvoId)?.ativa,
          ...marcas,
        },
        dados: { ...dados, impressao: imp },
      })
    } else saida.push({ item: { ...base, rotulo: nome, ...marcas }, dados: { ...dados, impressao: imp } })
  }

  for (const m of p.memorias) {
    if (!escolhido('memoria', m.chave)) continue
    const titulo = (m.titulo ?? '').trim()
    const rotulo = (titulo || m.texto).replace(/\s+/g, ' ').slice(0, 80)
    const base: ItemDoPlano = { tipo: 'memoria', chave: m.chave, rotulo, acao: 'criar' }
    if (repetido('memoria', m.chave)) {
      saida.push({ item: { ...base, acao: 'pular', motivo: 'repetido' }, dados: {} })
      continue
    }
    if (m.agente && !agentesQueVem.has(m.agente)) {
      saida.push({ item: { ...base, acao: 'pular', motivo: 'agente_fora' }, dados: {} })
      continue
    }
    const corpo = cabe(m.texto, LIMITES_PACOTE.memoria)
    const limpo = semSegredo(corpo.texto)
    const dados = { agente: m.agente, titulo, texto: limpo.texto, ...(m.sempre ? { sempre: true } : {}) }
    const imp = impressao(dados)
    const marcas = {
      ...(corpo.cortou ? { cortado: ['texto'] } : {}),
      ...(limpo.oculto ? { segredoOculto: true } : {}),
    }
    const antes = existe('memoria', m.chave, (id) =>
      m.agente ? Boolean(db.memoria(id)) : Boolean(db.pagina(id)),
    )
    if (antes)
      saida.push({
        item: {
          ...base,
          acao: antes.impressao === imp ? 'igual' : 'atualizar',
          alvoId: antes.alvoId,
          ...marcas,
        },
        dados: { ...dados, impressao: imp },
      })
    else saida.push({ item: { ...base, ...marcas }, dados: { ...dados, impressao: imp } })
  }
  return saida.map((x) =>
    x.item.tipo === 'habilidade'
      ? { ...x, dados: { ...x.dados, donos: donosDaHabilidade.get(x.item.chave) ?? [] } }
      : x,
  )
}

export function cerebroDosImportados(
  db: Banco,
  ws: Workspace,
  pedido?: { provedor: Provedor; modelo: string },
) {
  if (pedido) return pedido
  if (ws.ajustes.cerebroPadrao) return ws.ajustes.cerebroPadrao
  const principal = ws.ajustes.principalId ? db.agente(ws.ajustes.principalId) : null
  if (principal) return { provedor: principal.provedor, modelo: principal.modelo }
  return { provedor: 'demo' as Provedor, modelo: 'demo' }
}

export function aplica(deps: DepsImportacao, ws: Workspace, pessoaId: Id, ped: PedidoImportacao) {
  const { db } = deps
  const avisa = deps.avisa as (wsId: Id, aviso: Record<string, unknown>) => void
  const p = ped.pacote
  const previstos = monta(deps, ws, pessoaId, ped)
  const cerebro = cerebroDosImportados(db, ws, ped.cerebro)
  const marca = (item: ItemDoPlano, alvoId: Id, imp: string, adotado = false) =>
    db.marcaImportado({
      workspaceId: ws.id,
      pessoaId,
      app: p.origem.app,
      ref: p.origem.ref,
      tipo: item.tipo,
      chave: item.chave,
      alvoId,
      impressao: imp,
      adotado,
    })
  const agenteDe = new Map<string, Id>()
  const canalDe = new Map<string, Id>()
  const habilidades: { id: Id; donos: string[] }[] = []
  for (const x of previstos)
    if (x.item.alvoId && x.item.tipo === 'agente') agenteDe.set(x.item.chave, x.item.alvoId)
    else if (x.item.alvoId && x.item.tipo === 'canal') canalDe.set(x.item.chave, x.item.alvoId)
  const feitos: ItemDoPlano[] = []
  for (const { item, dados } of previstos) {
    if (item.acao === 'pular' || item.acao === 'igual') {
      feitos.push(item)
      continue
    }
    const d = dados
    const t = (v?: string | null) => v ?? ''
    try {
      if (item.tipo === 'habilidade') {
        const imp = impressao({
          nome: t(d.nome),
          titulo: t(d.titulo),
          descricao: d.descricao,
          instrucao: t(d.instrucao),
          ...(d.anexos?.length ? { anexos: d.anexos } : {}),
        })
        let id = item.alvoId
        if (id)
          db.atualizaHabilidade(id, { titulo: t(d.titulo), descricao: d.descricao, instrucao: d.instrucao })
        else
          id = db.criaHabilidade({
            workspaceId: ws.id,
            nome: t(d.nome),
            titulo: t(d.titulo),
            descricao: d.descricao,
            instrucao: t(d.instrucao),
          }).id
        new TabelaAnexos(db).troca(id, d.anexos ?? [])
        marca(item, id, imp)
        habilidades.push({ id, donos: d.donos as unknown as string[] })
        const h = db.habilidade(id)
        if (h) avisa(ws.id, { tipo: 'habilidade', habilidade: h })
        feitos.push({ ...item, alvoId: id })
      } else if (item.tipo === 'agente') {
        let a: Agente
        const modelo = modeloDoSubagente(d.modeloDaOrigem, cerebro.provedor) ?? cerebro.modelo
        if (item.alvoId) {
          const atual = db.agente(item.alvoId) as Agente
          a = db.atualizaAgente(item.alvoId, {
            funcao: d.funcao,
            instrucoes: d.instrucoes,
            ...(d.acessos ? { acessos: { ...atual.acessos, ...d.acessos } } : {}),
          }) as Agente
        } else {
          const outros = db.agentes(ws.id)
          const auto = aparenciaAutomatica(outros.map((x) => ({ chapeu: x.chapeu, cor: x.cor })))
          a = db.criaAgente(ws.id, {
            nome: t(d.nome),
            funcao: d.funcao,
            instrucoes: d.instrucoes,
            cor: (d.cor as string | null) ?? auto.cor,
            chapeu: (d.chapeu as string | null) ?? auto.chapeu,
            expressao: (d.expressao as string | null) ?? expressaoAutomatica(outros.map((x) => x.expressao)),
            provedor: cerebro.provedor,
            modelo,
            ...(d.acessos ? { acessos: d.acessos } : {}),
            responsavelId: pessoaId,
            criadoPor: pessoaId,
          } as Parameters<Banco['criaAgente']>[1])
          deps.direta(ws.id, pessoaId, a)
        }
        marca(item, a.id, t(d.impressao))
        agenteDe.set(item.chave, a.id)
        avisa(ws.id, { tipo: 'agente', agente: a })
        feitos.push({ ...item, alvoId: a.id })
      } else if (item.tipo === 'canal') {
        const lista = (d.agentes as unknown as { chave: string; sempre: boolean }[])
          .map((x) => ({ id: agenteDe.get(x.chave), sempre: x.sempre }))
          .filter((x): x is { id: Id; sempre: boolean } => Boolean(x.id))
        let id = item.alvoId
        if (!id) {
          id = db.criaConversa(ws.id, 'canal', t(d.nome), [{ tipo: 'pessoa', id: pessoaId }], {
            descricao: d.descricao,
          }).id
        }
        const c = db.conversa(id) as Conversa
        const ja = new Set(db.participantes(id).map((x) => `${x.tipo}:${x.id}`))
        if (!ja.has(`pessoa:${pessoaId}`) && !item.adotado)
          db.adicionaParticipante(id, { tipo: 'pessoa', id: pessoaId })
        for (const x of lista)
          if (!ja.has(`agente:${x.id}`)) db.adicionaParticipante(id, { tipo: 'agente', id: x.id })
        const respostas = { ...(c.respostas ?? {}) }
        for (const x of lista)
          if (x.sempre && !(item.adotado && ja.has(`agente:${x.id}`))) respostas[x.id] = 'sempre'
        db.atualizaConversa(id, { respostas })
        marca(item, id, t(d.impressao), Boolean(item.adotado))
        canalDe.set(item.chave, id)
        avisa(ws.id, { tipo: 'conversa', conversa: db.conversa(id) })
        feitos.push({ ...item, alvoId: id })
      } else if (item.tipo === 'rotina') {
        const agenteId = agenteDe.get(t(d.agente)) as Id
        const canal = d.canal as string | null
        const conversaId = canal
          ? (canalDe.get(canal) ?? null)
          : deps.direta(ws.id, pessoaId, db.agente(agenteId) as Agente).id
        const quando = d.quando as string
        const webhook = quando === 'webhook'
        let id = item.alvoId
        if (id) {
          const atual = db.rotina(id)
          db.atualizaRotina(id, {
            nome: t(d.nome),
            instrucao: t(d.instrucao),
            ...(webhook ? {} : { quando }),
            ...(atual?.ativa && !webhook && quando !== 'uma vez'
              ? { proximaEm: proxima(quando, Date.now(), ws.ajustes.fuso) }
              : {}),
          })
        } else {
          const r = db.criaRotina({
            workspaceId: ws.id,
            agenteId,
            nome: t(d.nome),
            quando,
            instrucao: t(d.instrucao),
            conversaId,
            gatilho: webhook ? 'webhook' : 'agenda',
            token: webhook ? crypto.randomUUID().replace(/-/g, '') : null,
            proximaEm: quando === 'uma vez' ? (d.em as number) : null,
          })
          db.atualizaRotina(r.id, { ativa: false })
          id = r.id
        }
        marca(item, id, t(d.impressao))
        const r = db.rotina(id)
        if (r) avisa(ws.id, { tipo: 'rotina', rotina: r })
        feitos.push({ ...item, alvoId: id })
      } else if (item.tipo === 'memoria') {
        const agente = d.agente as string | null
        const titulo = (d.titulo as string) || ''
        let id = item.alvoId
        if (agente) {
          const texto = titulo ? `${titulo}: ${d.texto}` : (d.texto as string)
          if (id) db.atualizaMemoria(id, { texto })
          else
            id = db.criaMemoria({
              workspaceId: ws.id,
              agenteId: agenteDe.get(agente) as Id,
              texto,
              origem: 'pessoa',
            }).id
        } else {
          const n = deMarkdown(
            `importado/${titulo || item.chave}.md`,
            `# ${titulo || 'Nota importada'}\n\n${d.texto}`,
            ws.ajustes.cerebro,
          )
          const dadosPagina = {
            titulo: n.titulo.slice(0, 120),
            resumo: n.resumo.slice(0, 200),
            corpo: n.corpo.slice(0, 60_000),
            tipo: n.tipo,
            tags: n.tags.slice(0, 20),
            ...(d.sempre === true ? { sempre: true } : {}),
          }
          if (id) db.atualizaPagina(id, { ...dadosPagina, editorTipo: 'pessoa', editorId: pessoaId })
          else {
            const slug = db.paginaPorSlug(ws.id, n.slug) ? `${n.slug}-${item.chave.slice(0, 8)}` : n.slug
            id = db.criaPagina({
              workspaceId: ws.id,
              slug,
              ...dadosPagina,
              autorTipo: 'pessoa',
              autorId: pessoaId,
            }).id
          }
        }
        marca(item, id as Id, t(d.impressao))
        feitos.push({ ...item, alvoId: id as Id })
      }
    } catch {
      feitos.push({ ...item, acao: 'pular', motivo: 'falhou' })
    }
  }
  for (const h of habilidades) {
    const donos = h.donos.map((k) => agenteDe.get(k)).filter(Boolean) as Id[]
    if (donos.length === 1) db.atualizaHabilidade(h.id, { agenteId: donos[0] })
  }
  db.registra({
    workspaceId: ws.id,
    tipo: 'time.importado',
    atorTipo: 'pessoa',
    atorId: pessoaId,
    resumo: `Importou um time: ${feitos.filter((i) => i.acao === 'criar').length} criados, ${feitos.filter((i) => i.acao === 'atualizar').length} atualizados`,
    dados: { app: p.origem.app, contagem: contagem(feitos) },
  })
  return feitos
}

export function contagem(itens: ItemDoPlano[]) {
  const c: Record<string, number> = {}
  for (const i of itens) c[i.acao] = (c[i.acao] ?? 0) + 1
  return c
}
