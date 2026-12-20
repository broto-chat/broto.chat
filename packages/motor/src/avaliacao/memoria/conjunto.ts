export interface Lembranca {
  id: string
  texto: string
}

export interface Pergunta {
  consulta: string
  esperado: string | null
  idVelho?: string
}

export const AGENTE = 'seiva'

export const lembrancas: Lembranca[] = [
  { id: 'm01', texto: 'Mora em Maceió, perto da praia de Pajuçara' },
  { id: 'm02', texto: 'Prefere café sem açúcar pela manhã' },
  { id: 'm03', texto: 'A reunião de equipe é toda sexta às 10h' },
  { id: 'm04', texto: 'Tem um cachorro chamado Bidu, da raça beagle' },
  { id: 'm05', texto: 'Trabalha como contadora numa empresa de logística' },
  { id: 'm06', texto: 'Alergia a camarão, evitar restaurantes de frutos do mar' },
  { id: 'm07', texto: 'O aniversário da irmã Clara é em 14 de março' },
  { id: 'm08', texto: 'Usa o banco Nubank para as despesas do dia a dia' },
  { id: 'm09', texto: 'Prefere receber relatórios em planilha, não em PDF' },
  { id: 'm10', texto: 'Estuda inglês às terças e quintas à noite' },
  { id: 'm11', texto: 'O carro é um Fiat Argo prata, placa final 7' },
  { id: 'm12', texto: 'Quer viajar para Lisboa em setembro' },
  { id: 'm13', texto: 'Treina corrida no parque três vezes por semana' },
  { id: 'm14', texto: 'O contador do sócio se chama Raimundo' },
  { id: 'm15', texto: 'Não gosta de ligações, prefere mensagem escrita' },
  { id: 'm16', texto: 'A conta de luz vence todo dia 10' },
  { id: 'm17', texto: 'Plano de saúde da Unimed, titular com dois dependentes' },
  { id: 'm18', texto: 'Lê livros de ficção científica antes de dormir' },
  { id: 'm19', texto: 'O filho Pedro joga futsal aos sábados de manhã' },
  { id: 'm20', texto: 'Usa o Notion para organizar tarefas pessoais' },
  { id: 'm21', texto: 'Prefere respostas curtas, sem rodeios' },
  { id: 'm22', texto: 'A senha do wifi do escritório fica com a recepção' },
  { id: 'm23', texto: 'Faz declaração de imposto de renda com ajuda do contador em abril' },
  { id: 'm24', texto: 'Fuso de trabalho é o horário de Brasília' },
  { id: 'm25', texto: 'Tem reunião mensal com o cliente Atlas na primeira segunda do mês' },
  { id: 'm26', texto: 'Não come carne vermelha desde 2024' },
  { id: 'm27', texto: 'A academia fica na avenida Fernandes Lima' },
  { id: 'm28', texto: 'O orçamento mensal de mercado é de 1500 reais' },
  { id: 'm29', texto: 'Mudou para Recife, mora agora no bairro da Boa Viagem' },
  { id: 'm30', texto: 'Agora toma café com um pouco de açúcar mascavo' },
  { id: 'm31', texto: 'A reunião de equipe passou para as quartas às 14h' },
  { id: 'm32', texto: 'Trocou de banco, agora usa o Inter para as despesas do dia a dia' },
  { id: 'm33', texto: 'O orçamento mensal de mercado subiu para 1800 reais' },
]

export const perguntas: Pergunta[] = [
  { consulta: 'onde a pessoa mora?', esperado: 'm29', idVelho: 'm01' },
  { consulta: 'como toma café?', esperado: 'm30', idVelho: 'm02' },
  { consulta: 'quando é a reunião de equipe?', esperado: 'm31', idVelho: 'm03' },
  { consulta: 'qual banco usa nas despesas do dia a dia?', esperado: 'm32', idVelho: 'm08' },
  { consulta: 'quanto é o orçamento mensal de mercado?', esperado: 'm33', idVelho: 'm28' },
  { consulta: 'nome do cachorro', esperado: 'm04' },
  { consulta: 'qual a profissão dela?', esperado: 'm05' },
  { consulta: 'tem alergia a alguma comida?', esperado: 'm06' },
  { consulta: 'aniversário da irmã', esperado: 'm07' },
  { consulta: 'formato de relatório preferido', esperado: 'm09' },
  { consulta: 'quando estuda inglês', esperado: 'm10' },
  { consulta: 'qual é o carro?', esperado: 'm11' },
  { consulta: 'planos de viagem para Lisboa', esperado: 'm12' },
  { consulta: 'quantas vezes treina corrida', esperado: 'm13' },
  { consulta: 'quem é o contador do sócio?', esperado: 'm14' },
  { consulta: 'prefere ligação ou mensagem?', esperado: 'm15' },
  { consulta: 'dia de vencimento da conta de luz', esperado: 'm16' },
  { consulta: 'qual o plano de saúde?', esperado: 'm17' },
  { consulta: 'que tipo de livro lê antes de dormir', esperado: 'm18' },
  { consulta: 'quando o Pedro joga futsal', esperado: 'm19' },
  { consulta: 'ferramenta para organizar tarefas', esperado: 'm20' },
  { consulta: 'tamanho das respostas que prefere', esperado: 'm21' },
  { consulta: 'quem guarda a senha do wifi do escritório', esperado: 'm22' },
  { consulta: 'imposto de renda com quem', esperado: 'm23' },
  { consulta: 'fuso de trabalho', esperado: 'm24' },
  { consulta: 'reunião com o cliente Atlas', esperado: 'm25' },
  { consulta: 'come carne vermelha?', esperado: 'm26' },
  { consulta: 'onde fica a academia', esperado: 'm27' },
  { consulta: 'qual o número do passaporte?', esperado: null },
  { consulta: 'cor favorita de tinta de parede', esperado: null },
  { consulta: 'senha do cofre do banco', esperado: null },
  { consulta: 'time de futebol para o qual torce', esperado: null },
  { consulta: 'remédio de uso contínuo', esperado: null },
  { consulta: 'endereço da casa de praia', esperado: null },
  { consulta: 'nome do pet-shop de confiança', esperado: null },
  { consulta: 'valor do aluguel', esperado: null },
]
