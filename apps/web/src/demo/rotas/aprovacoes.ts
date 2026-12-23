import type { Aprovacao } from '@broto/tipos'
import { agente, criaItemCofreDemo, registra } from '../criadores'
import { agora, aprovacoes, avisa, cofre, continuacoes, ErroPedido, eu } from '../estado'
import { exige, type Pedido, type Resposta } from '../servidor'

function decide(ap: Aprovacao, decisao: 'approved' | 'declined', sempre: boolean) {
  if (ap.estado !== 'pending') throw new ErroPedido(409, 'This approval has already been decided.')
  Object.assign(ap, { estado: decisao, decididaPor: eu.id, decididaEm: agora() })
  avisa({ tipo: 'aprovacao', aprovacao: ap })
  registra(
    decisao === 'approved' ? 'aprovacao.aprovada' : 'aprovacao.recusada',
    `${decisao === 'approved' ? 'Approved' : 'Declined'}: ${ap.titulo}`,
    {
      tipo: 'person',
      id: eu.id,
    },
  )
  if (sempre && decisao === 'approved' && ap.liberavel) {
    const a = agente(ap.agenteId)
    if (a && !a.sempreAprovado.includes(ap.ferramenta)) {
      a.sempreAprovado = [...a.sempreAprovado, ap.ferramenta]
      avisa({ tipo: 'agente', agente: a })
    }
  }
  continuacoes.get(ap.execucaoId)?.()
  return ap
}

export function rotas(p: Pedido): Resposta | undefined {
  const [, , r2, r3] = p.partes
  const b = p.corpo
  switch (r2) {
    case 'aprovacoes': {
      if (!r3) {
        const estado = p.busca.get('estado')
        return [200, aprovacoes.filter((a) => !estado || a.estado === estado)]
      }
      const ap = exige(aprovacoes.find((x) => x.id === r3))
      if (ap.ferramenta === 'cofre_pedir' && b.decisao !== 'declined') {
        if (ap.estado !== 'pending') throw new ErroPedido(409, 'This approval has already been decided.')
        if (!b.valor) throw new ErroPedido(400, 'Enter the value to store.')
        const args = ap.argumentos as { tipo?: string; nome?: string; site?: string; motivo?: string }
        const nome = String(args.nome ?? 'CHAVE')
        const existe = cofre.find((x) => x.nome.toLowerCase() === nome.toLowerCase())
        if (existe)
          Object.assign(existe, {
            atualizadoEm: agora(),
            ...(b.usuario ? { usuario: String(b.usuario) } : {}),
          })
        else
          criaItemCofreDemo({
            tipo: args.tipo === 'login' ? 'login' : 'chave',
            nome,
            site: args.site ?? '',
            usuario: String(b.usuario ?? ''),
            descricao: args.motivo ?? '',
            agentes: [ap.agenteId],
          })
      }
      return [200, decide(ap, b.decisao === 'declined' ? 'declined' : 'approved', Boolean(b.sempre))]
    }
  }
  return undefined
}
