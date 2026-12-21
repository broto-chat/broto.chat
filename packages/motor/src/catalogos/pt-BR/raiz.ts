import type { en } from '../en/raiz'

export const ptBR: Record<keyof typeof en, string> = {
  'barra.chaveUsada': 'Chave já usada com outro pedido',
  'barra.indisponivel': 'Comando não disponível aqui',
  'barra.falhou': 'Não deu certo. Tente de novo',
  'barra.precisaOk': 'Precisa do cartão de ok',
  'barra.desc.ir': 'Abre uma tela ou conversa',
  'barra.desc.nova conversa': 'Começa uma conversa nova',
  'barra.desc.pausar': 'Pausa a execução em curso',
  'barra.desc.continuar': 'Retoma a execução pausada',
  'barra.desc.assumir': 'Assume o controle da máquina',
  'hardware.aviso':
    'Este modelo precisa de uns {preciso} GB e a máquina tem {ram} GB. Pode ficar lento ou travar.',
  'conta.semConta':
    'Nenhuma conta de IA ({provedor}) conectada. Conecte uma em Configurações › Contas de IA.',
  'conta.desconectada':
    'A conta de IA ({provedor}) está desconectada. Reconecte em Configurações › Contas de IA.',
  'conta.loginExpirado':
    'O login da conta de IA ({provedor}) venceu. Entre de novo em Configurações › Contas de IA.',
  'conta.creditoEsgotado':
    'O crédito da conta de IA ({provedor}) acabou. Adicione crédito ou troque a conta em Configurações › Contas de IA.',
  'conta.limiteVolta': 'O limite de uso da conta de IA ({provedor}) acabou. Volta {quando}.',
  'conta.limiteEspere':
    'O limite de uso da conta de IA ({provedor}) acabou. Espere um pouco ou troque a conta.',
  'conta.pedidoGrande':
    'O pedido ficou grande demais para o {provedor}: algum app conectado traz ferramentas demais. Em Apps, tire grupos de ferramentas do endereço do app ou o acesso dos agentes que não usam.',
  'conta.contextoEstourado':
    'O contexto do {provedor} encheu e não se esvazia: algo lido ou devolvido por uma ferramenta é grande demais. Repetir do mesmo jeito estoura de novo; peça em partes menores ou comece uma conversa nova.',
  'conta.falha':
    'O {provedor} não conseguiu terminar. Tente de novo; se repetir, o motivo está em Configurações › Workspace › Relatório de erros.',
}
