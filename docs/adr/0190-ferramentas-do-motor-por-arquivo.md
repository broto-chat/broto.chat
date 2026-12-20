# 0190. Ferramentas do motor por arquivo, achadas por uma lista gerada

Data: 18/12/2026 · Estado: aceito (segue as ADRs 0087, 0159 e 0165)

## Contexto

`packages/motor/src/ferramentas.ts` tinha cerca de 4.000 linhas: o `Contexto` das ferramentas,
dezenas de ajudantes e a lista `FERRAMENTAS`, montada num array e em vários `FERRAMENTAS.push`.
Ferramenta nova editava esse arquivo, e dois agentes com ferramentas diferentes se encontravam nele.

## Decisão

- **Um grupo de ferramentas por arquivo** em `packages/motor/src/ferramentas/<grupo>.ts`
  (arquivos, comandos, processos, web, tarefas, retorno, conversas, memória, wiki, tela, cofre,
  navegador). Cada arquivo exporta `ferramentas: Ferramenta[]` e `ORDEM`, a posição do grupo na
  lista. Os ajudantes de um grupo só ficam no arquivo dele; os de mais de um grupo, o `Contexto` e o
  tipo `Ferramenta` ficam em `ferramentas/comum.ts`, que não importa nenhum grupo.
- **A lista é gerada:** `bun run ferramentas` (`scripts/gera-ferramentas.ts`) escreve
  `ferramentas/indice.ts` com os grupos na `ORDEM` de cada arquivo, e `scripts/ferramentas.test.ts`
  falha se a lista gravada não for a da pasta. Arquivo sem `ORDEM` quebra a geração. É a mesma
  convenção das rotas do servidor (ADR 0165), pelo mesmo motivo: no binário compilado não há pasta
  para listar em tempo de execução.
- **`ferramentas.ts` é só o registro:** junta os grupos da lista com as ferramentas de código,
  gestão e zeladoria, e guarda `ferramenta`, `disponiveis`, `pedeUmaPessoa`, `acaoDe`,
  `sempreValido` e `camadasDe`. A ordem final é a de antes: a ordem em que as ferramentas chegam ao
  modelo não mudou.
- **Ferramenta nova:** no arquivo do grupo dela, ou num arquivo novo com uma `ORDEM` depois das
  outras; depois `bun run ferramentas`. O registro não muda.

## O porquê que estava nos comentários do código

- `dentro` nunca deixa um caminho sair da pasta do agente. Ler um arquivo cai na pasta do servidor
  quando ele não está na máquina (um anexo que não chegou lá, um arquivo de antes da máquina).
- O ambiente de um comando no servidor põe no PATH o que o agente instalou na própria pasta (`npm i
  -g` cai em `.ferramentas/`, sem root), primeiro as do agente, depois as do time. Comando que não
  existe faz o agente ler como instalar em vez de parar e perguntar.
- Comando pesado (instalar, montar, testar, clonar) espera uma vaga na máquina e confere o disco
  antes, e a espera cabe no limite da ferramenta (10 min). Em Linux e Mac o comando roda com
  pipefail; no Windows vai como veio (PowerShell). A pessoa e o rastro veem o comando pedido; a
  máquina roda o executado. A saída volta com os segredos escondidos.
- O git entra no github.com com o token do time por um helper que só responde ao `get`, lendo a
  variável (o token não vai em argumento nem em arquivo); `git@github.com` vira https; uma chave do
  cofre (`GH_TOKEN`, `GITHUB_TOKEN`) vence.
- O laço de alta confiança: antes de abrir ou juntar um PR num repositório com `broto.json`, o
  contrato tem de ter passado naquele commit; para juntar vale também o nível de confiança do ramo
  principal. O contrato, o histórico e os arquivos do PR vêm do GitHub pelo token do servidor, nunca
  do git da pasta do agente, que ele consegue forjar.
- Reservar ADR lê e grava as reservas dos colegas sem esperar nada no meio: dois pedidos juntos
  nunca saem com o mesmo número.
- Processo pesado em segundo plano ocupa uma vaga da máquina até terminar. A saída de um processo é
  mascarada com os valores do cofre que ele recebeu e o token do time; depois de um reinício os
  valores são buscados de novo pelos nomes, e sem conseguir a saída fica retida. A vigia de um
  servidor de desenvolvimento dura até 7 dias; processo parado de propósito não acorda ninguém.
- Página lida só com o que uma pessoa veria (sem script, style, comentários nem texto escondido);
  página HTML quase sem texto avisa que o site monta o conteúdo no navegador. Cada execução mostra
  até 10 imagens da web.
- A rede do agente (#527): cada salto passa pela lista de sites e pela conferência de destino; um
  host interno escrito na lista de sites vale como exceção explícita, e lista vazia nunca libera a
  rede interna. O navegador da pessoa segue a mesma regra (#994). A primeira leitura de uma vigia
  confere o endereço e a lista na hora.
- A conferência de destino (`destinoSeguro.ts`) vale para o agente, o MCP por HTTP e o OAuth. Ela
  acontece depois do DNS e todos os endereços do nome têm de ser públicos; texto que não é IP conta
  como interno. O pedido vai ao IP já conferido (a URL leva o IP, o `Host` leva o nome e, em https,
  o certificado é conferido contra o nome pelo `tls.servername`, que o Bun tem desde a 1.4.1), então
  um DNS rebinding entre a conferência e a conexão não muda o destino. O IPv4 vai primeiro, para
  máquina sem rota IPv6 não ficar sem resposta, e o próximo IP só é tentado quando a conexão nem
  abriu, para nada ser enviado duas vezes. O redirecionamento é seguido à mão e conferido a cada
  salto: 301, 302 e 303 viram GET sem corpo, como no navegador, e `authorization`, `cookie` e
  `proxy-authorization` não seguem para outra origem. A porta do próprio servidor (#702) só abre
  com a exceção escrita com a porta: a exceção só pelo nome (`localhost`) não a libera.
- Conteúdo de fora (página, arquivo, API, comando, app) chega ao modelo com três defesas contra
  injeção de instrução (`conteudoDeFora.ts`): o HTML vira só o texto que uma pessoa veria, sem os
  elementos e estilos que escondem; saem os caracteres que escondem ou reordenam texto (bidi,
  largura zero, tags Unicode, seletores de variação suplementares e o ZWJ fora de emoji); e o
  resultado vai num envelope `<dado_de_fora origem="...">`, que o prompt do sistema diz nunca ser
  instrução e que o conteúdo não consegue fechar por dentro. A leitura do HTML é linear e lê como o
  navegador, para uma página maliciosa não travar o servidor nem esconder do conversor o que a
  pessoa vê. As classes de caracteres invisíveis vão por escape no código: nenhum caractere
  invisível de verdade no arquivo, e um teste confere.
- O cofre: o agente usa logins e chaves sem nunca ver o valor. O login só vale na página do site
  dele, conferida antes de pôr qualquer valor; com senha, só texto, porque uma foto poderia mostrar o
  valor; o valor usado é lembrado só na memória do servidor, para ser trocado por `••••` em tudo que
  a página devolve (e a foto fica retida se a página o mostrava). O histórico do item guarda quem
  usou, uma linha por hora. Nome de arquivo baixado vem do site e entra no envelope como dado
  (#1007).
- Tarefas: o agente enxerga as sem dono, as dele e as de colegas sem setor ou do mesmo setor (a
  regra das notas); o principal vê o quadro todo. A tarefa de uma ferramenta é a do número que o
  agente mandou ou a da execução, para quem trabalha numa tarefa pela conversa também guardar prova e
  marcar item. O retorno de uma sessão de tarefa lembra o número dela. O trabalho de uma tarefa em
  segundo plano continua dela. Até 3 trabalhos em segundo plano e 20 vigias por agente.
- Conversas: a linha de "já estou indo" é uma só, até 200 caracteres, sem `@` que acorde alguém, e
  linha com cara de chave é recusada. Um agente manda no máximo 5 mensagens para fora da conversa
  numa execução. A cadeia de agentes chamando agentes tem um limite de passos sem uma pessoa no meio.
- Memória: o que já está guardado não vira uma segunda linha; a busca tenta a similaridade local e
  cai na busca por palavras. As notas de um setor só aparecem para os agentes dele.
- Tela: a máquina tem de estar ligada e livre (ninguém assumiu a tela); antes da foto, confere se a
  página mostra uma senha do cofre. Ferramenta que pede uma ação de uma pessoa não expira com o
  prazo das aprovações de risco: esperar não é recusar.
- "Liberar sempre" de ferramenta de app guarda `nome@impressão` e só vale enquanto a definição tem a
  mesma impressão.

## Consequências

- `ferramentas.ts` tem cerca de 60 linhas; o maior grupo (comandos) tem cerca de 500, e `comum.ts`, perto de 650.
- `ferramentasDeCodigo.ts`, `ferramentasGestao.ts` e `ferramentasZeladoria.ts` entraram depois na
  pasta como `codigo.ts` (`ORDEM` 13), `gestao.ts` (14) e `zeladoria.ts` (15), na mesma ordem em que
  o registro os juntava, e o registro passou a ser só `GRUPOS.flat()`. Os ajudantes das
  ferramentas de gestão ficaram em `comumGestao.ts`: arquivo que começa por `comum` não entra na
  lista. O porquê dos comentários que saíram: o braço direito age em nome de quem pediu (numa
  rotina, de quem cuida do agente) e nunca passa do que essa pessoa poderia fazer na tela; tudo vira
  histórico de mudanças com antes, depois e desfazer, e a proposta não muda nada antes de uma
  pessoa aplicar. Depois de mudar acessos, ele conta o que ficou valendo de verdade, lido do banco,
  e não o que achou que mudou. Ler o time não pede ok: a regra "gestão do time" é para mudar.
