import type { VoiceSituation } from '@broto/types'
import type { Pedido, Resposta } from '../servidor'

const vozDemo: Omit<VoiceSituation, 'transcreve' | 'usando' | 'local'> = {
  motor: { tipo: 'local', modelo: 'parakeet-tdt-v3' },
  localDisponivel: true,
  locais: [
    { id: 'parakeet-tdt-v3', situacao: { estado: 'pronto' } },
    { id: 'whisper-small', situacao: { estado: 'ausente' } },
  ],
  chaveGuardada: false,
}

function situacaoVozDemo(): VoiceSituation {
  const m = vozDemo.motor
  const pronto =
    m?.tipo !== 'local' || vozDemo.locais.find((l) => l.id === m.modelo)?.situacao.estado === 'pronto'
  const usando = !m
    ? 'OpenAI, whisper-1'
    : m.tipo === 'local'
      ? `${m.modelo === 'parakeet-tdt-v3' ? 'Parakeet TDT v3' : 'Whisper Small'}, on this server`
      : m.modelo
  return {
    ...vozDemo,
    transcreve: pronto,
    usando: pronto ? usando : null,
    local: pronto && m?.tipo === 'local',
  }
}

export function rotas(p: Pedido): Resposta | undefined {
  const [, , r2, r3, r4] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'voz': {
      if (!r3 && m === 'PUT') {
        vozDemo.motor = (b.motor as VoiceSituation['motor']) ?? null
        if (b.chave !== undefined) vozDemo.chaveGuardada = Boolean(b.chave)
        return [200, situacaoVozDemo()]
      }
      if (r3 === 'transcreve')
        return [200, { texto: 'Teo, review the PR for the account screen and let me know when it passes.' }]
      if (r3 === 'local' && r4) {
        const l = vozDemo.locais.find((x) => x.id === r4)
        if (l) l.situacao = m === 'DELETE' ? { estado: 'ausente' } : { estado: 'pronto' }
        return [m === 'POST' ? 202 : 200, situacaoVozDemo()]
      }
      return [200, situacaoVozDemo()]
    }
  }
  return undefined
}
