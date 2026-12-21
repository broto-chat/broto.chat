import type { PassoDepois } from '@broto/tipos/versoes'
import { comparaVersao } from './saude'

const NOTAS: Record<string, string[]> = {
  '0.2.0': [
    'Tela Servidor mostra a saúde do servidor, com cópia, HTTPS e disco.',
    'A caixa de entrada avisa quando o servidor precisa de você.',
  ],
  '0.2.1': [
    'Versão nova do servidor aparece no alto da tela, com Atualizar agora, e entra sozinha de madrugada.',
    'Várias contas Claude por login, e cada agente escolhe a IA que usa.',
    'Agentes falam nos canais, chamam colegas com @ e perguntam com opções.',
    'Integrações: apps de fora escrevem nos canais com o próprio token.',
  ],
  '0.2.2': [
    'Todo agente tem computador com navegador: numa VPS, a máquina Este servidor liga sozinha.',
    'Quando só você pode fazer algo na tela, o agente pede: você assume, faz e devolve, e ele segue.',
    'Só quem cuida de um agente assume a tela dele.',
  ],
  '0.2.3': [
    'O que o navegador do agente baixa (planilhas, PDFs, relatórios) chega na conversa para você abrir.',
    'Ler o GitHub, o Jira e o Confluence não pede mais ok, e "aprovar sempre" vale para os pedidos iguais.',
    'Com o GitHub ligado, os agentes clonam, fazem commit, push e abrem PR pelo terminal, sem chave no cofre.',
  ],
  '0.2.4': [
    'Os agentes sabem que o GitHub ligado ao time já vale no terminal, e a VPS ganha o git para eles.',
  ],
  '0.2.5': [
    'Agentes rodam servidores e builds em segundo plano e voltam à conversa quando terminam.',
    'Agentes voltam quando uma página muda ou quando chamam um link de retorno deles.',
    'Trabalho longo vai para o segundo plano, e o agente segue respondendo enquanto isso.',
    'O computador do agente vem com Node, pnpm, Python e compiladores, e uma pasta compartilhada.',
    'Mensagens de voz, enquetes e avisos no celular.',
  ],
  '0.2.6': [
    'Agentes com Claude Code voltam a rodar comandos: o pedido de ok aparece na conversa e o GitHub do time vale.',
  ],
  '0.2.7': ['Chaves do cofre que um processo em segundo plano imprime chegam escondidas na conversa.'],
  '0.2.8': [
    'Caixa de entrada própria: o que espera você fica em cima, com aprovar, responder e votar ali mesmo.',
    'Contrato do projeto: com um broto.json no repositório, o agente confere testes e regras e só abre o PR quando tudo passa.',
    'Provas na tarefa: prints, vídeo e diagrama de estados para revisar o trabalho rodando, e o botão Virar regra do projeto.',
    'Até 50 agentes ao mesmo tempo, com o que você pede na frente da fila e o painel Trabalho, Operação.',
  ],
  '0.2.9': [
    'Agente que chama outro com @ na resposta acorda o colega, e o fluxo PM, dev e QA anda sozinho.',
    'No canal, sem @, responde quem já está na conversa; "Lia, ..." também chama.',
    'Quem diz que volta depois tem o retorno marcado, e status repetido não sai de novo.',
    'Aprovar o resto deste trabalho: um ok libera os próximos pedidos que podem ser desfeitos.',
  ],
  '0.2.10': [
    'O computador de cada agente tem área de trabalho: barra, doca com navegador, arquivos e terminal.',
    'A miniatura da tela não pisca mais e nunca liga a tela só para se mostrar.',
    'O agente digita o login do cofre que recebeu direto no campo da página, sem ver a senha.',
    'Pedido de ajuda na tela espera até 30 minutos, e o ok que chega depois acorda o agente.',
  ],
  '0.2.11': [
    'Traga o seu time de outro gerenciador de agentes, ou leve o daqui, em Configurações › Trazer e levar o time.',
    'Habilidades por link do GitHub, reações nas mensagens e consulta só de leitura a um banco Postgres do cofre.',
    'O notch ganhou movimento: a ilha abre com mola, os Brotos deslizam entre as vistas e cada cartão tem a sua cor.',
    'Conta Claude no limite agora diz quando volta e passa para a próxima conta; vídeos e zips entregues abrem certo.',
  ],
  '0.2.12': [
    'App de celular para iPhone e Android: conversas ao vivo, Caixa com aprovar, agentes, tarefas e avisos, com o Broto igual ao do computador.',
    'Traga o seu time de outro gerenciador ou os agentes do Claude Code, em Configurações › Trazer e levar o time.',
    'Rotinas disparadas por eventos do GitHub, e mensagem agendada para sair no horário que você escolher.',
    'Laço do projeto no painel Operação: o que entrou, o que voltou e quanto demorou, por repositório.',
    'Exporte a conversa em Markdown, e o app do computador ganhou ícone novo.',
  ],
  '0.2.13': [
    'Com o time inteiro trabalhando, a tela não trava mais: só os Brotos que importam naquele momento se mexem.',
    'A máquina dos agentes não cai mais quando o computador fica ocupado, e os comandos no meio não se perdem.',
    'Tarefa que passa o trabalho para o segundo plano espera por ele, em vez de ir para revisão sem nada feito.',
    'Instalar numa VPS: as boas-vindas montam o comando com domínio ou Tailscale, e o celular diz por que um link não serve.',
  ],
  '0.2.14': [
    'O notch agora é só do braço direito: um Broto, o número do que pede você e avisos só dele, sem cobrir a câmera.',
    'Aprove, responda perguntas e converse com o braço direito pelo notch, sem abrir o app.',
    'O notch chegou ao Windows: uma ilha flutuante no topo da tela.',
    'As perguntas dos agentes aparecem no Início, e o trabalho em segundo plano pode levar até 3 horas.',
  ],
  '0.2.15': [
    'O broto.chat agora mora em github.com/broto-chat/broto-chat: atualizações e instalação vêm de lá.',
    'Ícone novo: o Broto espiando, no Mac, no Windows, no Linux e no celular.',
  ],
  '0.2.16': [
    'Notch: abre quando o mouse para em cima, não a cada passada, e fecha quando o mouse sai.',
    'O notch mostra o workspace aberto no app e avisa na hora quando o braço direito não consegue responder.',
    'O notch aparece em todas as telas, e nos ajustes você escolhe em quais.',
  ],
  '0.2.17': [
    'Apps: conecte outra conta do mesmo app, reconecte sem perder quem usa e mande cabeçalhos extras.',
    'Datadog na loja de apps, e o token do GitHub com o botão Criar token.',
    'Instaladores: .dmg no Mac, instalador no Windows e .deb no Linux.',
  ],
  '0.2.18': ['No Mac sem notch, o notch aparece desenhado no topo da tela, no lugar da pílula.'],
  '0.2.19': [
    'Sua conta ganha ícones lisos de perfil: escolha a forma e a cor. O padrão é o Broto dourado.',
    'O workspace mostra a logo do time ou um símbolo próprio, no lugar das iniciais.',
  ],
  '0.2.20': [
    'Dev e QA criados pela conversa já nascem com terminal, e quem não tem diz o que falta e quem libera.',
    'Os agentes usam o GitHub pelo git e pelo gh, instalam o que falta sem pedir, e o que um entrega chega à pasta dos outros.',
    'Menos barulho: um pedido de ok por vez dizendo o quê, e a tarefa não volta sozinha em laço quando o agente espera alguém.',
    'Horas sempre no seu fuso, o pedido de ajuda na tela não expira, e o limite da conta de IA retoma sozinho.',
  ],
  '0.2.21': [
    'Ditado em qualquer conversa, com o motor de voz escolhido por workspace.',
    'O campo de pedir fica sempre embaixo do notch aberto, e a conversa some ao trocar de workspace.',
    'Time na mesma máquina sem derrubá-la: instalar, montar e testar esperam a vez, e o disco é conferido antes.',
    'Com a conta de IA no limite ou a máquina fora, o trabalho espera e retoma sozinho, sem repetir avisos.',
  ],
  '0.2.22': [
    'Ditado ao vivo: o texto aparece no campo enquanto você fala.',
    'Reuniões: grave a chamada sem robô, acompanhe a transcrição ao vivo e receba as notas com decisões e próximos passos.',
    'Pergunte sobre as suas reuniões, escolha o modelo das notas e siga o Google Agenda, com aviso na hora de cada reunião.',
    'No notch: a gravação em andamento, o lembrete da agenda, a chamada identificada e as notas prontas.',
  ],
  '0.2.23': [
    'Configurações organizadas em Você, Workspace e Agentes, com Visão geral, busca por ajuste e desfazer.',
    'Onde o broto roda: servidor, este computador, máquinas e celular numa página só.',
    'Em cada app, o que os agentes fizeram: o último uso, as falhas da semana e cada chamada.',
    'VPS nova mostra o preço, e o app pergunta o que fazer quando o servidor local não liga.',
  ],
  '0.2.24': [
    'Os agentes leem o quadro de tarefas: a lista com dono e estado, e cada tarefa inteira.',
    'Menos "continua parado": o status sem novidade sai uma vez só.',
    'No Mac, o navegador dos agentes funciona sem tela, sem mexer na sua.',
    'O CI confere o título e o coautor de cada PR.',
  ],
  '0.2.25': [
    'Reuniões no app voltam a ouvir os outros da chamada, não só o seu microfone.',
    'Sem permissão para o som do computador, a reunião avisa e abre os Ajustes do Mac.',
  ],
  '0.2.26': [
    'Disco quase cheio: os agentes param sozinhos antes que algo seja gravado pela metade.',
    'O app mostra quanto espaço sobra e volta sozinho quando você libera espaço.',
  ],
  '0.2.27': [
    'O PM move o quadro: estado, dono, prioridade e tarefas repetidas, sempre com o motivo.',
    'Reconectar a conta de IA não derruba mais quem está trabalhando: o trabalho espera e segue.',
    'No canal, quem você chama responde; os outros ficam quietos.',
  ],
  '0.2.28': [
    'No app de computador, o login mostra onde você vai entrar e troca entre este computador e os seus servidores.',
    'A barra de menu ganha Ir para, com a mesma lista, para trocar sem sair da conta.',
  ],
  '0.2.29': [
    'Reuniões no Mac: o som do computador não cai mais quando o fone ou a saída de som mudam.',
    'Nada se perde: o áudio fica guardado, o que não chegou ao servidor vai depois, e a reunião que ficou aberta pode continuar.',
    'Transcrição mais certa: trechos nas pausas naturais, sem as frases que o motor inventa e com o eco tirado palavra por palavra.',
    'O notch sabe qual app está na chamada, pergunta uma vez e para de gravar quando ela acaba.',
    'Próximos passos viram tarefas do quadro, os nomes certos entram no dicionário e cada tópico das notas abre a fala de onde veio.',
  ],
  '0.2.30': [
    'O time se arruma sozinho: limpa as cópias de trabalho paradas e só pergunta o que é decisão, na tela Organização.',
    'Agentes buscam no código, leem arquivos em trechos e editam só o trecho que muda.',
    'Conectar o Datadog não trava mais o Claude Code: o app entra só com o grupo padrão de ferramentas.',
  ],
  '0.2.31': [
    'App com muitas ferramentas não trava mais o Claude Code: o agente acha a ferramenta do app quando precisa.',
    'Converse por voz com o agente, e ele responde falando, com a voz deste servidor.',
    'Quando um agente não termina, o motivo aparece claro, com o que fazer.',
  ],
  '0.2.32': [
    'A versão nova aparece numa pílula no pé da barra lateral, com a porcentagem do download, e o disco quase cheio ganha um aviso ali.',
    'IA e uso mostra os provedores no topo: o que cada um tem, quantos agentes usam e o que pede atenção.',
    'No notch, o botão direito na ilha tira o notch, e o trackpad dá um toque quando chega um pedido.',
  ],
  '0.2.33': [
    'Credencial da AWS no cofre: cada comando recebe só uma sessão de 15 minutos, nunca a chave.',
    'LaunchDarkly e Cloudflare na loja de apps, começando só com leitura.',
    'O favicon agora é o ícone do app.',
  ],
  '0.2.34': [
    'Codex como provedor: agentes trabalham com o seu plano do ChatGPT ou com uma chave da OpenAI.',
    'Em IA e uso, instale o Codex neste servidor com um botão e conecte a conta pelo código do ChatGPT.',
  ],
  '0.2.35': [
    'A conexão do Datadog feita antes da 0.2.30 se corrige sozinha: sai do grupo com centenas de ferramentas e fica só no padrão, sem precisar entrar de novo.',
  ],
  '0.2.36': ['Escolha o tamanho do notch aberto em Ajustes › Este computador: menor, padrão ou maior.'],
  '0.2.37': [
    'O app de computador roda um servidor só e fecha sozinho os que sobraram de aberturas antigas.',
    'Os agentes não acumulam trabalho automático e a tarefa parada recebe um recado antes de virar pergunta.',
    'O verificador independente revisa as entregas sozinho, e o veredito aparece no painel de operação.',
  ],
}

const PASSOS: Record<string, PassoDepois[]> = {}

export interface NotasDesde {
  versoes: { versao: string; notas: string[] }[]
  passos: PassoDepois[]
}

export const notasDaVersao = (versao: string): string[] => NOTAS[versao] ?? []

export function notasDesde(
  vista: string | null,
  atual: string,
  notas: Record<string, string[]> = NOTAS,
  passos: Record<string, PassoDepois[]> = PASSOS,
): NotasDesde {
  const versoes = [...new Set([...Object.keys(notas), ...Object.keys(passos)])]
    .filter((v) => comparaVersao(v, atual) <= 0 && (vista ? comparaVersao(v, vista) > 0 : v === atual))
    .sort((a, b) => comparaVersao(b, a))
  const tipos = new Set<string>()
  const juntos: PassoDepois[] = []
  for (const v of versoes)
    for (const p of passos[v] ?? []) {
      if (tipos.has(p.tipo)) continue
      tipos.add(p.tipo)
      juntos.push(p)
    }
  return {
    versoes: versoes.map((v) => ({ versao: v, notas: notas[v] ?? [] })).filter((v) => v.notas.length > 0),
    passos: juntos,
  }
}
