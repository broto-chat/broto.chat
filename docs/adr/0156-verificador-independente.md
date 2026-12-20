# 0156. Verificador independente: quem escreveu o PR não dá o veredito, e o veredito é do conteúdo

- Status: aceito
- Data: 2026-12-17
- Relacionados: 0089 (laço de alta confiança), 0092 (níveis de confiança)

## Contexto

No laço do ADR 0089, quem confere o trabalho é o próprio agente que o escreveu, e a conferência é
presa ao commit. Times que rodam milhares de PRs de agentes por mês pedem mais antes de deixar um
PR juntar sozinho:

- **Um veredito de quem não escreveu o código.** O autor tende a confirmar a própria hipótese e a
  descrição que ele mesmo escreveu. CI verde e bot aprovando não são veredito: alguém precisa rodar
  os portões de novo, provar o comportamento e ler o diff desconfiando da descrição do PR.
- **O veredito preso ao conteúdo, não ao commit.** Um rebase limpo sobre o principal muda o commit
  sem mudar o que o PR faz e não deveria pedir outra verificação. Uma mudança de conteúdo deveria.

## Decisão

1. **Ferramenta `verificar_pr`** (grupo comandos, risco alto, como `verificar_projeto`). Quem
   verifica é outro agente do time, acionado como qualquer trabalho: o autor pede a um colega na
   conversa ou numa tarefa, ou a pessoa e o PM escolhem. O broto não sorteia o verificador. O
   verificador prepara uma cópia do ramo do PR (`preparar_copia` com `base` em
   `origin/<ramo do PR>`) e roda `verificar_pr` com a pasta, o número do PR, o veredito (aprova ou
   reprova), o motivo, a auditoria do diff (o que ele faz de fato, arquivo por arquivo, e onde
   difere da descrição) e a prova do comportamento (o que rodou e o que viu).
2. **O que a ferramenta confere antes de registrar.** Lê o PR no GitHub com o token do time (como
   no ADR 0092): a cópia precisa estar no commit que o GitHub tem na ponta do PR e sem mudança fora
   de commit. Roda o contrato e os portões de novo na cópia. Um "aprova" com o contrato falhando é
   registrado como "reprova", com os portões que falharam no motivo.
3. **O que fica registrado.** O veredito, na memória do servidor, preso ao repositório e ao
   patch-id do PR. O evento `contrato.verificado` com `papel: 'verificador'`, quem verificou
   (`verificadorId`, `verificador`), o número do PR, o commit, o patch-id, o veredito, o motivo e os
   portões que falharam. A verificação do autor ganha os mesmos campos com `papel: 'autor'`. Dentro
   de uma tarefa, a verificação vira a prova "Verificação independente do PR", com a auditoria e a
   prova do comportamento. Essa prova não conta como a prova do nível 2, que continua sendo do
   trabalho.
4. **Patch-id em vez de commit.** O patch-id é o do `git patch-id --stable`: ignora números de
   linha, ids de objeto e espaços, e não depende da ordem dos arquivos. O broto calcula no servidor,
   com a mesma conta do git, sobre o diff que o GitHub devolve para o PR. A verificação do autor
   também guarda o patch-id do diff do ramo contra o principal. Ao juntar, vale a verificação do
   autor no commit que o GitHub tem no PR **ou** num commit com o mesmo patch-id; e vale o veredito
   do verificador com o mesmo patch-id. Rebase limpo mantém os dois; mudança de conteúdo pede outra
   verificação. Ler o diff do GitHub falhou: nega (falha fechada).
5. **Quem é autor, pelo que o servidor vê, não pelo que o agente declara.** O token do GitHub é um
   só para o time, e o autor dos commits é o que o clone disser, então nenhum dos dois serve. São
   autores de um PR:
   - quem criou o ramo do PR com `preparar_copia`;
   - quem tentou abrir o PR pelo broto (`gh pr create` ou `gh pr ready` pelo `rodar_comando`, ou
     `create_pull_request` do app), mesmo que o portão tenha barrado;
   - quem rodou `verificar_projeto` no ramo do PR ou num commit com o mesmo patch-id: conferir como
     autor é dizer que o trabalho é seu;
   - quem pede para juntar.
   O autor que roda `verificar_pr` no próprio PR é recusado. Ao juntar, o broto recalcula os autores
   e só aceita o veredito mais recente de quem não está entre eles.
6. **Onde passa a ser exigido: níveis 2 e 3.** Juntar sozinho (`gh pr merge` ou `merge_pull_request`
   do app) pede, além de tudo do ADR 0092, um veredito que aprova, de um verificador independente,
   para o patch-id do PR. Faltou: o PR não junta, e o agente recebe o que fazer (pedir a um colega
   que não escreveu o código para rodar `verificar_pr`). Veredito que reprova segura a junção com o
   motivo. Nos níveis 0 e 1, nada muda: quem junta é a pessoa, e o veredito só aparece para ela.
7. **Quem já está no nível 2.** Continua precisando da prova anexada à tarefa e do laço provado; o
   que muda é que o PR deixa de juntar só com a conferência do autor. O nível 3 também passa a pedir
   o verificador: sem provas anexadas, o veredito independente é o que sobra entre o autor e a
   junção. O nível não muda sozinho; quem não quiser o verificador desce o nível no `broto.json` do
   principal.
8. **O prompt de quem roda comandos** diz, curto: nos níveis 2 e 3, o PR só junta com o veredito
   de outro agente; quem verifica não mexe no código e dá o veredito com o motivo.

## Consequências

- Cada PR que junta sozinho custa uma segunda execução dos portões, por outro agente. A fila com
  prioridade do ADR 0093 absorve isso; repositório com portões lentos sente mais.
- A métrica de verificações do ADR 0092 passa a contar também as do verificador (o campo `ok` é o
  contrato na cópia dele).
- Um PR cujo ramo muda de conteúdo depois do veredito volta a pedir verificação, mesmo que a mudança
  seja pequena: é o preço de não confiar no autor para dizer o que é pequeno.

## Limites conhecidos (revisão de segurança, 17/12/2026)

Valem os limites do ADR 0092: as travas são um aviso firme para quem segue as regras, e a barreira
real é a proteção de branch do remoto. Sobre o verificador:

- **Autoria só pelo que o broto vê.** Ramo criado à mão, PR aberto por um comando que escapa do
  padrão do `gh` (os mesmos do ADR 0092) e commit empurrado por fora do `rodar_comando` ou por um
  comando que esconde o `git push` não deixam rastro de autoria.
  Um agente que escreveu o código assim e depois roda `verificar_pr` passa por verificador.
- **O verificador não é barrado de mexer no ramo.** Se ele empurra um commit para o PR, o patch-id
  muda e o veredito dele deixa de valer. Desde a autoria por `git push` (abaixo), o push visto no
  `rodar_comando` também o torna autor do ramo; um push por fora do broto ainda não.
- **"Outro agente" é outra identidade no broto, não outro modelo nem outra conta de IA.** Dois agentes
  com o mesmo provedor e as mesmas instruções podem errar do mesmo jeito.
- **Os portões do verificador rodam sobre os arquivos do PR**, como os do autor: um PR que enfraquece
  um script chamado por um portão passa nos dois. A auditoria do diff é o que pode pegar isso, e ela
  é texto do agente, não checagem.
- **Auditoria e prova são declaradas**, não conferidas: o broto exige que existam e as guarda na
  tarefa, mas não sabe se o verificador de fato leu o diff ou rodou o que diz.
- **O patch-id do autor vem do clone dele** (o diff contra `origin/HEAD` da pasta), que ele consegue
  forjar. Por isso o veredito do verificador é conferido contra o patch-id do diff que o GitHub
  devolve, calculado no servidor, e não contra o do clone.
- **Mudança de contexto conta como mudança.** O patch-id inclui as linhas de contexto do diff: um
  rebase que muda as linhas em volta de um trecho alterado pede outra verificação, mesmo sem
  conflito.
- Os vereditos e a autoria ficam no banco (ver a atualização abaixo) e valem 6 horas. A conferência
  do próprio autor (o `verificar_projeto` passando no commit) continua na memória do servidor, como no
  ADR 0089: depois de reiniciar, o autor roda `verificar_projeto` de novo antes de juntar.

## Atualização: vereditos e autoria no banco (20/12/2026, #748)

- **Duas tabelas** (migração 71): `pr_autoria` guarda quem é autor de um PR, por repositório e por
  lugar (`ramo:<ramo>` ou `patch:<patch-id>`), com o papel (`criou_ramo`, `abriu_pr`, `conferiu`,
  `pediu_juntar`), o número do PR quando se sabe, e a primeira e a última vez. `pr_vereditos` guarda
  cada veredito: repositório, número, ramo, patch-id, commit, verificador, se aprova, motivo,
  auditoria, prova, quando e até quando vale. As consultas ficam no domínio `verificacoes` do
  `packages/db`.
- **O motor lê e grava lá**, não mais na memória: `preparar_copia`, `gh pr create|ready|merge`,
  `create_pull_request` e `merge_pull_request` do app, `verificar_projeto` e o pedido de juntar marcam
  autoria; `verificar_pr` grava o veredito; juntar recalcula os autores e consulta os vereditos no
  banco. Um reinício não derruba veredito válido nem esquece quem escreveu o PR.
- **Nenhuma trava muda.** Vale por 6 horas (`vale_ate`, gravado junto). Falha fechada: sem diff do
  GitHub, sem patch-id, nega. O patch-id do veredito é o do diff que o GitHub devolve, calculado no
  servidor. O autor que roda `verificar_pr` é recusado, e ao juntar só conta o veredito mais recente
  de quem não está entre os autores.
- **Mais estrito em dois pontos.** O veredito só vale no time em que foi dado (antes, a memória era
  uma só para o servidor). A autoria é lida de todos os times do servidor: ser autor em qualquer um
  basta para o veredito não contar.
- Guardamos todos os vereditos, não só o último de cada verificador: o histórico serve ao painel, e a
  consulta continua pegando o mais recente.

## Atualização: o broto aciona o verificador sozinho (20/12/2026, #748)

Substitui o "o broto não sorteia o verificador" do item 1.

- **Quando.** Um agente tenta juntar (`gh pr merge` ou `merge_pull_request` do app) num repositório
  com contrato em nível 2 ou 3, todas as outras travas passam e falta o veredito independente para
  o patch-id do PR (nenhum veredito, ou só o de um autor). Esse é o momento em que o PR está pronto
  para juntar. Veredito que reprova não aciona: o autor corrige primeiro.
- **Quem.** Entre os agentes do time que não estão pausados nem arquivados, têm o terminal
  (`comandos`) para escrever e escrevem no GitHub ligado ao time, e não estão entre os autores do PR
  (nem são quem pediu para juntar), o broto escolhe o que tem menos trabalhos na fila, rodando ou
  esperando; no empate, o mais antigo no time. Menos fila é o que devolve o veredito mais cedo, e a
  regra é previsível para quem olha o painel.
- **Como.** Uma tarefa do quadro para o escolhido ("Verificar o PR N de repositório"), com as
  instruções (`preparar_copia` com base no ramo do PR, ler o diff antes da descrição, provar o
  comportamento, `verificar_pr`, `remover_copia`, não mexer no código), e um trabalho com prioridade
  de tarefa, não de conversa (ADR 0093). O autor recebe que o pedido foi feito e encerra a vez. Quando
  o veredito chega, o broto enfileira um trabalho para o autor, na conversa ou tarefa de onde ele
  pediu, dizendo se aprovou ou reprovou.
- **Sem laço.** O pedido fica na tabela `pr_pedidos_verificacao` (migração 72), única por time,
  repositório e patch-id: o mesmo conteúdo nunca gera dois pedidos, mesmo depois de reiniciar. Um PR
  recebe no máximo 3 pedidos (um por conteúdo); depois, para. Se o verificador escolhido termina sem
  veredito, o broto não pede a outro para o mesmo conteúdo. A volta ao autor acontece uma vez por
  pedido (troca condicional de estado).
- **Sem candidato, sem veredito ou esgotado:** a pessoa de quem veio o trabalho do autor (e quem
  cuida dos ajustes do time) recebe um item na caixa de entrada, que leva ao painel de operação, em
  vez de o PR travar em silêncio. O item some quando um veredito chega.
- O agente segue podendo pedir a um colega por conta própria; a trava continua a mesma.

## Atualização: o papel e o veredito no painel (20/12/2026, #748)

- O painel de operação ganha "PRs e verificação independente, 7 dias": por PR (repositório e número),
  quem é autor e em que papel, quem verificou (ou quem foi escolhido), o veredito com o motivo e o
  estado: esperando verificação, aprovado, reprovado, vencido (passou das 6 horas) ou sem verificador
  (o broto não achou quem verificasse, o escolhido terminou sem veredito ou o PR passou de 3 pedidos).
  O laço de cada projeto mostra a mesma lista, só do repositório.
- A lista sai do banco (vereditos, pedidos e autoria dos últimos 7 dias), montada em
  `montaPrsDoPainel` nos tipos, para o servidor e a demonstração mostrarem o mesmo. Vale o conteúdo
  mais recente do PR: um pedido para um patch-id novo volta o PR para "esperando". O veredito de quem
  está entre os autores não conta no estado, como não conta para juntar.

## Atualização: autoria por `git push` (20/12/2026, #748)

- Antes de rodar, o `rodar_comando` procura `git push` no comando (também `git -C <pasta> push`). Para
  cada um, lê na pasta o ramo atual, o upstream e a URL do remoto nomeado (ou `origin`). Os ramos de
  destino são os dos refspecs (o lado depois de `:`, sem `+` e sem `refs/heads/`); sem refspec, ou com
  `HEAD`, contam o ramo atual e o do upstream. Quem empurra vira autor desses ramos no repositório do
  GitHub daquele remoto, com o papel `empurrou`, mesmo que o push falhe, como no `gh pr create`.
- **Por que é seguro.** Marcar autoria só torna a trava mais estrita: um engano a mais faz um
  veredito deixar de contar, nunca faz um contar. Por isso a leitura do comando é larga (casa
  `git push` até dentro de um texto), e o que ela não entende fica de fora sem abrir nada.
- **O que muda nos limites.** O verificador que empurra um commit para o ramo do PR vira autor dele:
  o veredito que ele der ao conteúdo novo deixa de contar como independente.
- **O que continua escapando.** Push por script, alias, variável, `sh -c` com o comando montado em
  tempo de execução ou por fora do broto não deixa rastro; o remoto apontado por URL que não é do
  GitHub também não. A barreira real continua sendo a proteção de branch do remoto (ADR 0092).
