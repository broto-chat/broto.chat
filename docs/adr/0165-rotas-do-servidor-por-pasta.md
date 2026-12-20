# 0165. Rotas do servidor por pasta: cada área num arquivo, descoberto por uma lista gerada

- Status: aceito
- Data: 2026-12-17
- Relacionados: 0087 (contrato do projeto e catraca), 0093 (escala para 50 agentes)

## Contexto

`apps/server/src/app.ts` tem cerca de 9.200 linhas e quase 290 registros de rota e middleware numa
função só, `criaApp`. Dos últimos 200 commits, 58 mexeram nele. Com dezenas de agentes em paralelo
(ADR 0093), toda função nova abre um ramo na mesma raiz: os PRs entram em conflito entre si, cada
rebase gasta contexto, e o agente lê milhares de linhas para achar onde encaixar uma rota.

A regra que queremos é a de qualquer código que escala com muitos autores: trabalho novo cria
arquivos isolados, achados por convenção, em vez de editar um arquivo comum. Função nova não edita
`app.ts`.

Uma restrição pesa na escolha da descoberta: o servidor roda de quatro jeitos, e três são um
binário compilado.

- `bun apps/server/src/main.ts` (desenvolvimento e a imagem Docker);
- `bun build src/main.ts` (o `build` do pacote);
- `bun build --compile` no `scripts/build-release.ts` (o servidor da VPS);
- `bun build --compile` no `apps/desktop/scripts/empacota.ts` (o servidor dentro do app de
  computador, para Mac, Windows e Linux).

No binário compilado não há pasta `src/rotas` para listar: um glob em tempo de execução
(`readdir`, `Bun.Glob`, `import()` com caminho montado) acha nada, ou acha só na máquina de quem
compilou. Só `import` estático entra no pacote com certeza.

## Decisão

### Onde fica cada coisa

| Caminho | O que é |
| --- | --- |
| `apps/server/src/rotas/<area>.ts` | Uma área de rotas (cofre, wiki, preferências...). Um arquivo por área. |
| `apps/server/src/rotas/indice.ts` | Lista gerada das áreas. Ninguém edita à mão. |
| `apps/server/src/http/pedido.ts` | O comum de todo pedido: `Vars`, `ComQuem`, `ErroPedido`, `corpo`, `exigeJson`, `doWs`. |
| `apps/server/src/http/permissoes.ts` | `criaPermissoes({ db, avisa })`: quem pode o quê e quem vê o quê. |
| `apps/server/src/http/contexto.ts` | O tipo `Contexto`, o que cada área recebe. |
| `apps/server/src/http/registro.ts` | `registraRotas(ctx)`: chama cada área da lista, na ordem dela. |
| `scripts/gera-rotas.ts` | Gera o `indice.ts` (`bun run rotas`). |

### O que uma área exporta

Uma função só, sempre com o mesmo nome:

```ts
import { corpo, doWs, ErroPedido } from '../http/pedido'
import type { Contexto } from '../http/contexto'

export function rotas({ w, db, avisa, exige }: Contexto) {
  w.get('/coisas', (c) => c.json(db.coisas(c.get('workspace').id)))
}
```

- `w` é o roteador do workspace: o caminho é relativo a `/api/w/:ws`, e quem chega ali já passou
  pela entrada (pessoa da sessão, membro do workspace, chaves carregadas). `c.get('pessoa')`,
  `c.get('workspace')` e `c.get('cargo')` estão sempre preenchidos.
- `app` é a raiz, para rotas públicas ou fora de um workspace (`/api/...`). Passa pelos middlewares
  globais (log, limite por IP, cabeçalhos de segurança, limite de corpo e trava de disco).
- Esquemas zod, constantes e estado da área (um limitador, um cache) ficam no próprio arquivo,
  dentro de `rotas` ou no topo do módulo.

### Como recebe as dependências

Pelo `Contexto`, montado uma vez em `criaApp` e passado a todas as áreas. Ele tem a raiz e o
roteador do workspace, `cfg`, `db`, `cifra`, `log`, `erros`, `avisa` e tudo de
`criaPermissoes` (`exige`, `permissoes`, `visao`, `visaoDe`, `leitor`, `doEscopo`,
`notasDoEscopo`, `eventoNoEscopo`, `registraMudancaDaTela`, `exigeGerencia`, `exigeNoCanal`,
`exigeFalar`, `entregasPara`...).

Os ajudantes puros (`corpo`, `ErroPedido`, `doWs`, `exigeJson`) a área importa direto de
`http/pedido.ts`: não dependem do servidor montado.

Quando uma área precisa de algo que ainda vive dentro de `criaApp` (o motor, as máquinas, a agenda),
o passo é tirar esse algo para um módulo próprio ou acrescentá-lo ao `Contexto`, num commit só para
isso, antes de mover a área. Nunca um parâmetro avulso para uma área só.

### Ajudantes comuns que saíram de `criaApp`

Saíram sem mudar comportamento. Os comentários ficaram aqui, porque arquivo novo nasce sem
comentário:

- `corpo` lê o JSON e valida com zod; inválido vira 400 com a mensagem do zod.
- `exigeJson` existe contra login CSRF: um formulário de outro site só manda `text/plain`,
  form-urlencoded ou multipart sem pré-voo, então login aceita só `application/json`.
- `doWs` devolve 404 quando o registro não existe ou é de outro workspace.
- `leitorDe` é a regra que corta execuções e pedidos de conversas alheias, a mesma no `/eventos` e
  nas rotas: participa da conversa? decide os pedidos do agente? Ver o trabalho inteiro de uma
  conversa alheia é só de quem decide os pedidos.
- `conversaDaExecucao` devolve `undefined` quando a execução foi apagada: a entrega fica só para quem
  decide.
- `visaoDe` é o que a pessoa vê (escopo, setores, agentes); os agentes das conversas dela sempre
  entram. `doEscopo` mantém o que não é de agente nenhum (tarefa só de pessoas, habilidade do time
  todo). `notasDoEscopo` dá as notas de setor só a quem vê o setor. `eventoNoEscopo` mostra na
  auditoria o que a pessoa fez e o que envolve um agente que ela vê.
- `registraMudancaDaTela` põe a mudança feita na tela no mesmo histórico das do braço direito.
- `http/arquivo.ts` (`nomeDeAnexo`, `tipoDeAnexo`, `cabecalhosDeArquivo`): o nome guardado perde a
  pasta, os caracteres de controle e os que o Windows não aceita, e fica em até 120 caracteres. O
  tipo gravado é o do navegador quando parece um tipo, senão o da extensão. Na volta, HTML e SVG
  vão como texto para não rodarem nada; sem extensão conhecida, vai como texto só se o conteúdo for
  texto, senão como binário para baixar; o nome vai com a extensão, para o arquivo baixado não
  virar "arquivo" sem tipo.
- `chaves.ts` (`SEGREDOS`) e `chaves`, `carregaChaves`, `ambiente` no `Contexto`: os segredos do
  workspace que o cofre de chaves aceita. Sem `VOZ_*`, a transcrição das mensagens de voz usa a
  conta OpenAI ou Groq (ADR 0077); sem `BRAVE_API_KEY` nem `SEARXNG_URL`, a busca na web dos
  agentes vai pelo DuckDuckGo (ADR 0074). As chaves decifradas ficam só em memória.
- `http/esquemas.ts`: os esquemas e validações que mais de uma área usa (agente, política, SSO,
  rotina). A rotina como a tela vê vai sem o segredo do endereço, que só sai em `url`, uma vez; o
  segredo de um webhook são 24 bytes aleatórios em base64url. Do SSO, quem não cuida dos ajustes vê
  só se está ligado. `contaIaId` null no agente volta para a conta automática (ADR 0029). Agente
  "somente local" nunca usa a nuvem, nem como cérebro nem como reserva. As reservas vão em ordem
  de tentativa, sem repetir o mesmo modelo na mesma conta.
- `conversaVisivel` (em `criaPermissoes`): a conversa do workspace em que a pessoa participa, ou
  404, o mesmo de uma conversa que não existe.

### Como o registro acha os arquivos

Por uma lista gerada, conferida no teste:

1. `bun run rotas` lê `apps/server/src/rotas/*.ts` (menos `indice.ts` e os `.test.ts`) e escreve
   `rotas/indice.ts`: um `import { rotas as <area> }` por arquivo e a lista `AREAS`, em ordem
   alfabética.
2. `scripts/rotas.test.ts` gera de novo e compara com o arquivo. Área nova sem lista atualizada, ou
   lista editada à mão, quebra o `bun test` (e o CI) com a mensagem de rodar `bun run rotas`.
3. Como são `import` estáticos, a lista entra no binário dos quatro jeitos de rodar.

O glob em tempo de execução foi descartado pela restrição do binário. Um plugin do bundler que
gerasse a lista na hora resolveria o binário, mas não o `bun src/main.ts` sem build, e seria uma peça
a mais em cada empacotamento.

### Trabalho de fundo de uma área

Uma área com relógio ou com algo que o `main.ts` chama (conferir contas na subida, enviar as
agendadas) devolve esse trabalho num objeto: `return { confereEnderecosContasIa }`. O relógio em
si passa pelo `relogios` do `Contexto`, o mesmo que o `encerra()` de `criaApp` para. O
`registraRotas` junta o que as áreas devolvem e devolve para `criaApp`, que repassa como antes. A
lista gerada é uma tupla, `[...] as const satisfies readonly Area[]`, para o tipo do que cada área
devolve chegar a `criaApp` (`Fundo`): num array comum o TypeScript reduz a união e fica só com a
área que não devolve nada. Um nome que nenhuma área devolve quebra o typecheck.

### Ordem de registro

O roteador do Hono roda os handlers na ordem em que foram registrados, e um caminho com parâmetro
(`/x/:id`) pode pegar o pedido de outro (`/x/novo`) registrado depois. Por isso:

- As áreas entram depois de todas as rotas que ainda estão em `app.ts` e antes de
  `app.route('/api/w/:ws', w)`, do 404 em JSON de `/api/*` e dos arquivos da web. O `app.route`
  copia as rotas de `w` no momento em que é chamado: o que entrasse depois não existiria.
- Entre si, as áreas entram em ordem alfabética.
- Uma área é dona de um prefixo: nenhum caminho dela pode casar com o de outra área ou com uma rota
  que ficou em `app.ts`. Antes de mover, confira com `grep` que o prefixo é só dela.
- Middleware global continua em `app.ts`, que define a ordem dele. Middleware de uma área só vale
  para o prefixo dela (`w.use('/coisas/*', ...)`) e fica no arquivo da área.

### A trava

A regra `rota-fora-da-pasta` no `broto.json` conta registros de rota por verbo (`app.get(`,
`w.post(`, `app.on(`...) em `apps/server/src`, fora de `rotas/` e dos testes. A catraca (ADR 0087)
guarda quantos cada arquivo já tinha: o número só cai, e arquivo novo começa do zero. Rota nova em
`app.ts` quebra a verificação; mover uma área pede `bun run verificar --descer` no mesmo PR.

Decisão de dezembro de 2026, ao fechar a #742: a regra conta só rotas. Middleware (`app.use(`,
`w.use(`), montagem (`app.route(`) e as sobras de caminho com `*` (os 404 em JSON e os arquivos
da web, `app.all('/api/*', ...)`, `app.get('*', ...)`) não contam: são os registros que esta
decisão manda ficar em `app.ts`, e contá-los deixava a catraca parada em 12 para sempre. Com a
regra assim, a catraca dela fica vazia e qualquer rota de verdade fora de `rotas/` quebra a
verificação.

### O porquê do que saiu de `app.ts` nas primeiras áreas

- `rotas/erros.ts`: cada pessoa conta no máximo 30 erros por minuto, para ninguém empurrar os
  erros de verdade para fora do registro. Só quem é dono baixa o relatório.
- `rotas/cofre.ts`: no PATCH, os padrões do esquema não sobrescrevem o que não veio no corpo. O
  valor de um item fica só na auditoria; o histórico de mudanças guarda o que dá para ver e voltar.
  O histórico do item diz quem guardou, trocou e usou.
- `rotas/wiki.ts` (também `/cerebro/*`): nota escrita por pessoa também não leva segredo, e o
  motivo volta na mensagem. A busca é a mesma dos agentes, com as sugeridas para quem revisa. A
  revisão aceita ou descarta o que um agente sugeriu; "ainda vale" confirma sem mudar o texto e zera
  o aviso de revisão. Exportar dá Markdown com frontmatter (abre no Obsidian); importar cria ou
  atualiza pelo endereço da nota.
- `rotas/tarefas.ts`: arquivar as feitas mexe só nas tarefas do escopo da pessoa, como a lista
  (#700). Começar de novo zera as voltas sozinho: a pessoa olhou e mandou seguir.
- `rotas/entregas.ts`: a entrega de quem não a vê dá 404, no arquivo e no fixar (#675).
- `rotas/push.ts` (`/api/push/*`, #478): a chave pública é do servidor; a inscrição é de cada
  aparelho da pessoa. O app de celular nativo guarda o token do Expo do aparelho com o prefixo
  `expo:`.
- `rotas/uso.ts`: o agregado soma por modelo, agente e conta de IA, com o custo estimado pela
  tabela de preço e a versão dela. A conta aparece só pelo apelido, nunca e-mail, chave ou final da
  chave. Sem cérebro guardado ou sem preço conhecido, só os tokens.
- `rotas/auditoria.ts`: a lista lê mais do que mostra, porque no escopo restrito parte dos eventos
  fica de fora. A exportação leva os eventos do período pedido, no escopo de quem pede, sem
  segredos.
- `rotas/convites.ts` (`/api/convite/*` e `/convites`): o link do convite é público e mostra de
  quem é; aceitar pede conta. O limite por IP de `/api/convite/*` continua global, em `app.ts`.
- `rotas/pessoas.ts` (`/pessoas` e `/membros`): sair do time é sempre possível; tirar outra pessoa
  é para donos e admins.
- `rotas/telegram.ts` (ADR 0071): quando ligar o bot falha, a mensagem bruta não volta, porque pode
  trazer a URL com o token.
- `rotas/memorias.ts` (`/memorias/*` e `/agentes/:id/memoria*`): organizar agora roda a mesma
  curadoria que roda sozinha uma vez por dia. Nenhum caminho dela casa com as outras rotas de
  `/agentes/:id/...`.
- `rotas/mudancas.ts` (`/mudancas` e `/propostas`, o histórico e as propostas do braço direito):
  quem vê a auditoria vê todas as mudanças; os outros, as dos agentes que veem, as das rotinas e as
  feitas nela mesma. Desfazer pede a mesma permissão que fazer. Uma proposta é conferida inteira,
  com as permissões de quem aplica, e só então aplicada numa transação: se um item falha no meio,
  nada fica pela metade. Cada item é conferido de novo na hora, porque pode depender de um
  anterior (criar o setor e pôr alguém nele). O que sai do banco (e-mail, app, máquina) só
  acontece depois que tudo foi gravado.
- `rotas/equipe.ts` (`/setores`, `/cargos`, `/equipe/*` e `/agentes/lote`): o supervisor do setor
  faz todos os agentes do setor responderem a ele. A mudança em lote (setor, responsável, cérebro,
  pausa) deixa como está cada agente que a pessoa não gerencia e o devolve na lista de recusados,
  com o motivo. O mapa mostra cada canal com os agentes dele e quem pediu ajuda a quem nas últimas
  24 horas; arrastar no mapa põe o agente num canal e o tira do outro, se veio de lá. O uso por
  pessoa traz pedidos, gasto, agentes mais usados, de quantos cuida e quantos criou, com o limite
  de cada um; sem "ver gastos de todos", só a própria linha. `/agentes/lote` não casa com nenhuma
  rota de `/agentes/:id` (não há POST de dois segmentos).
- `rotas/habilidades.ts`: o formato SKILL.md deixa a mesma habilidade servir para outros agentes
  (Claude Code e afins). Ativar uma proposta é a pessoa dizer que revisou; daí em diante vale para
  os agentes.
- `rotas/gravacoes.ts` (#277, ADR 0031): gravar uma tarefa só vale no servidor desta máquina, e o
  filtro de segredos roda no servidor. Aprovar guarda só a habilidade (proposta, versão 1) e apaga
  o bruto; descartar apaga o bruto, e a trilha guarda quem e quando, sem conteúdo.
- `rotas/time.ts` (`/time/*`): trazer e levar o time lê o arquivo de novo no servidor, nunca só no
  navegador. O time do Claude Code de um repositório do GitHub (`.claude/agents`, skills, commands e
  o `CLAUDE.md`) vira um pacote do broto, que a tela manda à prévia como qualquer arquivo de time.
- `rotas/integracoes.ts` (`/integracoes`, ADR 0057): o token da integração aparece só na resposta
  de quando ela é criada.
- `rotas/maquinas.ts` (`/maquinas/*` e `/nuvens/*`): o preço de cada tamanho vem do provedor, com
  a chave do cofre, guardado por uma hora; sem preço, a tela segue sem ele. Criar na nuvem espera a
  VPS ganhar um IP público e anota na máquina; com IP, a VPS ainda instala e se conecta, e sem
  sinal em 10 minutos a tela diz o que houve. A VPS que não chega ao fim sai de "criando" e mostra
  o porquê. A máquina conectada recebe o token uma vez só, no comando para instalar. Apagar apaga
  a VPS primeiro: se o provedor recusar, a máquina continua aqui para tentar de novo. Quando a
  máquina do time sai, os agentes sem máquina própria ficam só com a pasta (ADR 0059). A foto da
  tela serve à miniatura (quem quer ao vivo abre o VNC); a miniatura nunca liga a tela e, com a
  tela desligada ou a máquina fora, responde 204. O título da conversa de quem usa a tela só vai
  para quem participa dela.
- `rotas/conexoes.ts` (`/conexoes/*` e `/catalogo-apps`): os usos de uma conexão trazem o último
  uso e as chamadas e falhas dos últimos 7 dias, e as chamadas dos agentes da mais nova para a mais
  antiga. O catálogo deixa de fora os apps stdio quando o servidor não tem comando local (#691);
  comando local roda no processo do servidor, só quando ele deixa (ADR 0044). Os cabeçalhos extras
  são conferidos um a um, sem nome repetido; os valores vão para o cofre e os nomes ficam na
  conexão, e lista vazia apaga os que havia. App por HTTP só com https://, ou localhost para testes
  e servidores locais. Os segredos de uma conexão valem para o destino em que foram colados (por
  HTTP, a origem do endereço; num comando local, o comando e os argumentos): se o destino muda,
  nada do que foi colado segue para o novo (#678), e o destino fica na trilha sem segredo. App do
  catálogo aceita só a autenticação dele ou um dos modos de token que ele aceita; um modo que pede
  e-mail (Atlassian) vira `Basic base64(email:token)`. `automatico` entra aberto e, se o servidor
  recusar sem conta (401/403 ou pedido de entrar), passa para OAuth. Servidor próprio sem nome fica
  com o endereço até dizer o próprio nome. Quem usa começa seguro: o principal lê e escreve
  (escrever pede ok), os outros só leem, e quem cuida dos apps abre mais em "Quem usa".
  Reconectar entra de novo na mesma conta, ou troca token, cabeçalhos ou app OAuth, sem perder quem
  usa nem a marcação das ferramentas; em OAuth esquece a entrada de antes, e um token colado não
  substitui a entrada. O token do app do GitHub só vai para o servidor MCP do próprio GitHub. A
  pessoa decide que uma ferramenta de app só lê; a anotação do servidor não decide (ADR 0047).
  `liga` ficou em `app.ts` e entra no `Contexto`, porque a volta do OAuth e o app do GitHub também
  ligam conexões.
- `rotas/contasIa.ts` (`/contas-ia/*`, ADR 0028, 0029 e 0053): várias contas por pessoa; a
  credencial vai para o cofre de segredos e nunca volta, e só os 4 últimos caracteres aparecem
  quando a chave é longa o bastante para não vazar demais. Uma conta removida pode voltar por 10
  minutos; depois a credencial é apagada de vez (e a conta de login sai do `claude` e perde a
  pasta). Conta compatível com OpenAI salva antes da regra de endereço (#1017) para com um motivo
  em português se o endereço hoje seria recusado, e volta sozinha se a regra afrouxar; só mexe nas
  que nós mesmos paramos. O login de cada conta Claude é conferido no máximo a cada 10 minutos,
  porque a conferência roda o `claude`. O login é o do próprio `claude`, na página da Anthropic.
  A área devolve `confereEnderecosContasIa`, que `criaApp` roda na subida.
- `rotas/scim.ts` (`/scim` e `/scim/token` do workspace): o token do SCIM aparece uma vez só;
  guardamos o hash. As rotas `/scim/v2` de `scim.ts` entram nesta área quando o módulo antigo
  mudar.
- `rotas/sso.ts` (`/sso/*`, #688, ADR 0046): o segredo do cliente fica cifrado; o teste confere a
  descoberta do emissor. A prova de domínio é um registro TXT. A área devolve
  `reverificaDominiosSso`, que confere de novo o TXT dos domínios provados (#712) a cada 6 horas:
  registro que sumiu duas vezes seguidas solta o domínio; erro de rede não solta, para o DNS fora
  do ar não derrubar o SSO de ninguém. Sem registro (ENOTFOUND, ENODATA) conta como registro
  errado.
- `rotas/eventos.ts` (`/eventos`, o tempo real): a visão de quem ouve segue a mesma regra das rotas
  (#593) e é refeita quando passa algo que a muda, ou a cada 30 s. Quem saiu do time para de
  receber na hora e a conexão fecha; na dúvida, não entrega. Ouvir e pegar o que faltou acontecem
  no mesmo instante e de forma síncrona, sem aviso novo no meio do reenvio: nada some e nada repete
  (#694). O contrato do painel que a web relê está no ADR 0051.
  O filtro de cada aviso fica em `avisoVisivel.ts`, um caso por tipo: mensagem e conversa só para
  quem participa; mudança de escopo da conversa para quem participa e vê o agente; mensagem
  agendada só de quem escreveu; reunião e seus trechos só de quem gravou; canal ou setor apagado
  vai a todos (cada um tira da lista), só com o id, sem nome nem descrição. Execução e pedido de ok
  de conversa alheia saem reservados (id, estado, agente); quem decide o pedido o recebe inteiro
  mesmo sem ver o agente, porque o pedido é para ele (#662). Entrega segue a regra da rota (#675):
  se a execução foi apagada, não dá para saber a conversa e só quem decide vê. Cofre, conexões,
  máquinas, contas de IA, integrações, cargos, membros e workspace não têm dono: a lista é a mesma
  para todo o workspace. A trava de disco é do servidor inteiro e vai a todos. Tipo fora da lista
  (um cast, dado antigo) não é entregue, e tipo novo sem caso quebra o typecheck.
- `rotas/rotinas.ts`: rotina do GitHub leva o evento e, opcional, o repositório dono/repo. Rodar
  agora não mexe na agenda: entra na caixa do agente como um disparo avulso.
- `rotas/aprovacoes.ts` (`/delegacoes` e `/aprovacoes`, os pedidos entre agentes e os pedidos de
  ok): o corpo da decisão traz o que vale para o resto do trabalho (o que pode ser liberado e volta
  atrás), o que a pessoa digitou no cartão de `cofre_pedir` (vai direto para o cofre), a opção de
  `perguntar`, onde a pessoa decidiu (o cartão mostra "Você aprovou no celular"), como aprovou
  (segurar, tecla, dois passos ou toque; ação que não volta pede segurar) e a versão do pedido que
  ela viu: versão velha não decide nada (#533). O notch só aprova o que é baixo e volta; o resto se
  aprova no app (#655). Em `pedir_ajuda_na_tela` a pessoa fez e devolveu, e o recado opcional vai
  para o agente. Outra decisão pode chegar enquanto cifra (Conversa e notch): só uma fica (#533).
  Os pedidos do mesmo trabalho que já esperam saem junto. Para ferramenta de app, o "sempre" fica
  preso à impressão que a pessoa viu no pedido (ADR 0047); se a definição mudou até o clique, ou
  não há impressão, aprova só desta vez. "Aprovar sempre" vale também para os pedidos iguais que já
  esperam: mesma ferramenta, mesmo agente, mesma impressão (ADR 0061).
- `rotas/execucoes.ts`: o detalhe diz por que uma execução rodou e o que fez (eventos da caixa,
  passos, efeitos e pedidos). É o trabalho inteiro: de conversa alheia, só quem decide os pedidos
  do agente vê (#662). Salvar a execução como habilidade (#996) cria uma proposta, que a pessoa
  revisa e ativa, com a mesma regra do detalhe (#675): fora do escopo ou de conversa alheia, como
  se não existisse.
- `rotas/caixa.ts` (`/inicio`, `/caixa/*`, `/operacao/*`, `/servidor/saude` e `/resumo/*`): o
  início junta o que precisa da pessoa, quem trabalha e o que saiu. Os pedidos de ok que a pessoa
  decide vêm do responsável, do setor ou da permissão; sem ninguém cuidando do agente, quem pode
  aprovar qualquer agente vê. As propostas vão para quem gere agentes ou ajustes e para quem pediu
  a mudança. A saúde do servidor traz versão, cópia, HTTPS, disco e as máquinas do workspace. A
  caixa da pessoa mostra entregas, revisões e wiki só do que ela vê (#677). O painel de operação
  traz capacidade, quem faz o quê, a fila em ordem e os contratos dos projetos; o laço de um
  projeto traz entregas por semana, reversões, contrato e o que falta para juntar sozinho. O resumo
  de volta (#293) só lê a caixa e guarda visita e dispensa por dispositivo: na primeira vez num
  dispositivo não há "fora" para resumir; conversa (diretas e threads) a pessoa lê na conversa, e o
  resumo fica no que aconteceu com o trabalho. Repetir a dispensa no mesmo dispositivo em menos de
  1 minuto não gera outro rastro (#377).
- `rotas/agentes.ts` (`/agentes`, `/agentes/:id/*`): cada reserva com conta precisa de uma conta
  deste workspace, do mesmo provedor. Sem chapéu nem cor na criação, o padrão é um par que ninguém
  usa no workspace (#888, #910), e o rosto é automático, um dos menos usados. No PATCH, os padrões
  do esquema completo não sobrescrevem o que não veio. Autonomia é governança: cuidar do agente não
  basta, precisa da permissão própria. Trocar de provedor solta a conta fixa, que era do outro.
  Duplicar copia jeito, instruções, cérebro e acessos, sem memória nem conversas. As versões
  anteriores das instruções vêm da mais nova para a mais antiga. Nenhum caminho daqui casa com
  `/agentes/lote` (equipe) nem com `/agentes/:id/memoria*` (memórias).
- `rotas/conversas.ts` (`/conversas/*`, `/conversa-rapida`, `/cartoes/*`, `/mensagens/*` e
  `/anexos/:id`): nome de canal se guarda sem #, minúsculo e com hífen no lugar de espaço, e um
  nome que já é de outro canal é recusado (#703). A conversa rápida do notch (ADR 0049) é uma por
  pessoa e workspace, direta com a Seiva. Nos cartões (ADR 0032) a tela manda só `{acaoId}` e o
  servidor executa o que ele gravou; repetir não repete o efeito, e aprovar não executa: leva ao
  cartão de aprovação, com a autonomia da pessoa valendo. O escopo visível (#294) só reduz aqui;
  ampliar passa pelo cartão (#166). O agente precisa ser deste workspace e estar na conversa; só
  se guarda o que foge do padrão, e ninguém mexe em quem está acima (só o dono muda exceções de
  admins e donos). Editar uma mensagem sua faz o agente que ainda não respondeu ler a versão nova.
  A busca (ADR 0067) olha só as mensagens que a pessoa vê, com filtro de autor e de conversa.
  Responder um cartão de opções (ADR 0064) grava a escolha uma vez e a manda ao agente como
  mensagem da pessoa, pela mesma rota de quem escreve. Nas enquetes (ADR 0078) cada pessoa vota,
  lista vazia tira o voto, e a enquete fecha no prazo (conferido a cada minuto e uma vez na
  subida) ou quando todos votaram; o resultado volta ao agente como mensagem, e se a mensagem não
  sai o cartão volta a ficar aberto. Refazer faz o agente responder de novo ao último pedido da
  conversa ou thread. Exportar dá a conversa em Markdown, da mais antiga para a mais nova, em
  páginas até 10 mil. Os anexos (ADR 0068) sobem antes, crus, e vão na mensagem pelo id; o corpo
  cru impede um formulário de outro site de mandar sem pré-voo; imagem abre na tela e o resto só
  baixa.
- `rotas/voz.ts` recebeu `/voz`, `/voz/transcreve` e `/voz/dicionario/*`: a situação diz se a fala
  vira texto neste workspace, com que motor e como andam os modelos locais. Escolher o motor é de
  quem cuida das chaves de IA, como em `VOZ_URL`; só no modo chave o texto troca a chave guardada,
  null apaga e sem o campo fica a que há. O ditado manda WAV, que vira texto e volta para o campo,
  sem nada gravado; o corpo cru de áudio impede um formulário de outro site de mandar sem pré-voo.
  O dicionário dá ao motor os nomes que ele ouve e que as notas escrevem certo. O motor de voz e a
  transcrição continuam em `app.ts` (reuniões e mensagens também usam) e chegam pelo `voz` do
  `Contexto`; o modelo local só lê WAV PCM.
- `rotas/mensagens.ts` (`POST /conversas/:id/mensagens`, `/conversas/:id/agendadas` e
  `/agendadas/*`): a mensagem de pessoa confere permissões, grava, avisa e acorda quem responde;
  a rota usa o pedido e as agendadas usam a pessoa e o cargo lidos do banco. O id volta logo depois
  de gravar, antes do resto, para quem chama guardar o id mesmo que o resto falhe. Se a tela já
  transcreveu pelo ditado, vale o texto dela; senão o servidor tenta. Quem vai responder é
  conferido antes de gravar. O rastro guarda só o fato e os ids, nunca o texto. `/habilidade` no
  começo faz o pedido levar os passos salvos, e os anexos vão numa linha no fim. Na conversa direta
  responde o agente; no canal, quem foi chamado com @ ou pelo nome ("Max, refina isso"), ajustado
  pelo modo de cada agente: a mensagem que chama alguém acorda só os chamados, e "sempre" vale para
  a mensagem sem chamado (antes, uma mensagem para dois acordava os 13 do canal). Sem ninguém
  chamado, responde quem já está na conversa (a thread, ou o canal nas últimas horas). Mensagens
  seguidas viram uma execução só na caixa de cada agente. A origem (ADR 0049, hoje só o notch) vai
  ao rastro; os arquivos são os já enviados por esta pessoa nesta conversa (ADR 0068); na mensagem
  de voz (ADR 0077) o áudio é um dos anexos e o texto vem da transcrição. As agendadas passam
  pelas mesmas conferências ao agendar e de novo ao enviar, como a pessoa e com as permissões dela
  de agora; tentar de novo põe de volta na fila para daqui a 1 minuto; com o disco quase cheio a
  agendada espera em vez de sair pela metade; ela é marcada antes de enviar, para só um servidor
  enviar, e a que já saiu continua enviada mesmo que o resto do envio falhe. A área devolve
  `enviaAgendadas`.
- `rotas/reunioes.ts` (`/reunioes/*`, `/agenda/*` e `/api/agenda/google/volta`): a agenda do
  Google de cada pessoa é só leitura, com a chave cifrada por pessoa; a volta do Google é pública
  (quem volta é o navegador) e o state vale uma vez e só no mesmo navegador. Agenda desligada ou
  fora do ar não trava a reunião. As reuniões são gravadas pelo app de computador, transcritas aos
  trechos e resumidas no fim. A reunião dos outros nem aparece. O resumo de antes de um evento
  (das reuniões anteriores da mesma série, com o mesmo título ou com alguém em comum, últimos 90
  dias, até 5) fica guardado por 1 hora e vira o começo das notas se a pessoa abriu. A pergunta
  avulsa vai ao agente principal sem ferramentas e dá null sem IA de verdade; sem IA, o resumo
  junta as notas e as falas. O que o motor de voz ainda não transcreveu tem uma última chance
  antes das notas. O título sugerido pela IA só substitui o automático, nunca o da pessoa. Cada
  formato guarda a sua versão, os próximos passos viram ações (e tarefas, se a pessoa quiser), e o
  formato usado da última vez na série vale de novo. Na hora da reunião, quem tem a agenda ligada é
  avisado e o app oferece gravar com um toque (a área devolve `avisaReunioesComecando`); gravando
  um evento, a reunião leva o nome, o link e os participantes dele. Marcar uma ação feita também
  marca no texto das notas; a ação vira tarefa do quadro, que os agentes veem. Pedir uma mudança
  nas notas devolve a proposta sem salvar, para a pessoa ver a diferença e aplicar; trocar um nome
  que a transcrição errou troca na transcrição e nas notas e põe no dicionário; notas editadas
  levam os próximos passos junto. Cada trecho é WAV do microfone (eu) ou do som da chamada
  (outros), guardado antes de transcrever; se o motor falhar, fica pendente e é tentado de novo a
  cada minuto, até `TENTATIVAS_DO_TRECHO`. O que o motor inventa no silêncio sai antes de tudo; sem
  fone, o microfone repete o alto-falante, e sai só o eco, palavra por palavra, contra o som da
  chamada da mesma hora. O fim do que cada lado disse dá contexto e língua ao motor. Refazer a
  transcrição roda em segundo plano, em ordem e com a mesma limpeza, e só troca a antiga se a nova
  não perder demais. O servidor que caiu no meio de um resumo termina na subida. O áudio fica
  `DIAS_DO_AUDIO_DA_REUNIAO` dias depois do fim. Acabar para de aceitar trechos e começa o resumo.
  As `/reunioes/acoes` vêm antes de `/reunioes/:id` dentro da área.
- `rotas/workspace.ts` (`/`, `/previa`, `/exportar` e o `DELETE /` do workspace): dos apps de
  fora vai só o nome, para as mensagens deles mostrarem quem escreveu. Domínio que saiu do SSO fica
  livre para outro workspace provar (#688). O histórico guarda o que a tela mudou, menos o SSO, que
  tem segredo e tela própria. A cor nova repinta o app de todo mundo com o workspace aberto. O
  backup leva o cofre sem os valores, que só existem cifrados neste servidor. Apagar para antes o
  que estiver rodando. As prévias de link (ADR 0063) ficam em `app.ts`, que monta o leitor sem
  rede interna, e chegam pelo `Contexto`.
- `rotas/oauth.ts` (`/api/oauth/retorno`): a volta da entrada por OAuth de uma conexão é pública,
  porque quem volta é o navegador.
- `rotas/gancho.ts` (`/api/gancho/:token`, ADR 0081): o link de retorno de uma vigia é público,
  protegido pelo segredo do endereço.
- `rotas/gatilho.ts` (`/api/gatilho/:token`): o gatilho de rotina por webhook é público, protegido
  pelo segredo do endereço. Quem reenvia a mesma entrega (GitHub, Stripe, filas) manda o mesmo id,
  e a rotina roda uma vez só.
- `rotas/v1.ts` (`/api/v1/*`, ADR 0057): apps de fora escrevem nos canais com o próprio token, até
  60 mensagens por minuto por integração, para um robô não inundar o canal. Falha conta para o
  limite por IP (o mesmo de `/api/gatilho`), para tentar tokens não compensar. Quem foi marcado com
  @ (e quem responde a tudo no canal) lê e responde lá, como numa mensagem de pessoa.
- `rotas/servidor.ts` (`/api/servidor/*`, ADR 0058): só quem é dono do primeiro workspace (o dono
  do servidor) vê e atualiza a versão; num servidor com cadastro aberto, quem chega depois não
  mexe nele. A cópia e o disco do servidor (a saúde aponta para cá) também são só dele. O
  atualizador e o relógio dele continuam em `app.ts`.
- `rotas/maquinaPrograma.ts` (`/api/maquina/*`): instalar uma máquina usa o script e o programa
  servidos daqui mesmo, num arquivo só. O `programa.json` diz qual é o programa de agora, para a
  máquina comparar com o dela e se atualizar sozinha (#466). A pasta do programa
  (`DIR_MAQUINA`) fica em `app.ts`, porque o caminho sai de `import.meta.dir`, e chega pelo
  `Contexto`.
- `rotas/sistema.ts` (`/api/sistema/estado` e `/api/sistema/copia`): rotas que só o app de
  computador que ligou este servidor abre, pelo `APP_TOKEN` (`doApp`, que fica em `app.ts` e chega
  pelo `Contexto`). A cópia do banco vai para uma pasta que o app escolheu (o backup da noite ou o
  "copiar agora").
- `rotas/mcp.ts` (`/api/mcp/*`): a ponte das ferramentas para o Claude Code dos agentes e o
  conector de cada pessoa. O conector aceita um token pessoal (`brt_…`) no cabeçalho ou no fim do
  endereço, porque o claude.ai não deixa pôr cabeçalho num conector; cada ferramenta chama a
  própria API com o token, então vale exatamente o que a pessoa pode. O limite por IP de
  `/api/mcp/*` continua global, em `app.ts`.
- `rotas/conta.ts` (`/api/conta/*`, `/api/workspaces` e `/api/sistema/entrada-local`): o primeiro
  workspace nasce com o canal #geral e uma agente pronta para conversar. Sem convite, o cadastro
  só vale no primeiro acesso ou com o cadastro aberto (endereço local ou `CADASTRO_ABERTO`).
  Código de 2FA já usado (ou gasto por outro pedido) conta como errado. Quem já está dentro
  confere a senha (e o código, quando pedido) com o mesmo limite de tentativas do login, para uma
  sessão roubada não testar senhas sem espera (#577). Trocar a senha com 2FA ligado também pede o
  código; o link de "esqueci a senha" pedido antes deixa de valer (#710), o QR de celular aberto
  também, e quem tinha a senha antiga em outro navegador sai; os tokens pessoais ficam (scripts
  seguem rodando), a não ser que a pessoa peça, e a tela avisa quantos ficaram. Apagar a própria
  conta (#635, LGPD) pede senha (e código, com 2FA) e só vale se nenhum workspace ficar sem dono
  com gente dentro; onde a pessoa é o único dono e o único membro, o workspace some junto, e a
  checagem, as saídas e a conta apagada vão numa só transação. Tokens não vencem sozinhos; em HTTP
  fora da máquina e da tailnet o token trafega em claro e a tela pede HTTPS. Com 2FA ligado, trocar
  o autenticador só depois de desligar, que pede senha e código atual; o código que ligou não
  serve para entrar logo depois. Entrar neste computador sem senha (#356) é desligado por padrão,
  só em loopback e com bilhete de uso único (60 s) que o app pede com o `APP_TOKEN`. Parear o
  celular (#481): só uma sessão de navegador emite o bilhete de 2 minutos e uso único, guardado só
  na memória e só pelo hash; cada pessoa tem no máximo 5 QR valendo, e o sexto derruba o mais
  antigo; o bilhete vai no fragmento do endereço (`/parear#bilhete=`), que não chega a log de
  servidor nem de proxy; ver o link do QR (#1049) só mostra quem vai entrar, sem gastar o bilhete, e pedido de
  outro site não chega a ler o bilhete; o app de celular recebe a sessão na resposta, para guardar
  no cofre do aparelho. Só quem é dono recebe o aviso de servidor sem HTTPS (#460). `seguro`, `eu`
  e as rotas antigas de SSO, SCIM e senha continuam em `app.ts`.
- `rotas/saude.ts` (`/api/health` e `/api/metricas`): as métricas locais saem no texto do
  Prometheus e só com o token do servidor, nunca sem ele. A tela de "disco cheio" pergunta à saúde
  se já pode voltar.
- `rotas/senha.ts` (`/api/conta/esqueci` e `/api/conta/redefinir`, #710), que era `rotasSenha` em
  `recuperaSenha.ts`: o caminho de volta para quem não sabe a senha, como as contas criadas pelo
  SSO antes do #688. O link vai por e-mail como `…/redefinir-senha#t=<token>`; o token depois do
  `#` nunca chega a log de servidor ou proxy nem ao Referer. A resposta é a mesma exista a conta ou
  não, sai sem esperar o envio (o mesmo tempo com ou sem conta), e todo pedido conta para o limite,
  para ninguém encher a caixa de alguém nem varrer e-mails. Redefinir troca a senha uma vez e tira
  quem estava dentro com a senha antiga de todos os navegadores; não abre sessão, a pessoa entra
  pelo caminho normal, com o 2FA se tiver. `PedidosDeSenha` continua em `recuperaSenha.ts`: o
  link vale 30 minutos e uma vez, cada pessoa tem um só (o novo apaga o anterior), e só o hash do
  token fica guardado, na memória do processo. Reiniciar o servidor apaga todos, e a pessoa pede
  outro. Com mais de 10 mil pedidos valendo, os mais antigos saem primeiro.
- `rotas/scim.ts` recebeu `/scim/v2/*` (o `rotasScim` de `scim.ts`, que agora guarda só
  `hashTokenScim` e `novoTokenScim`): só filtros `atributo eq "valor"` são aceitos, o único que os
  provedores mandam na prática. Quem fala é o provedor do workspace, pelo token. Desativar ou
  apagar tira do time, mas dono fica: a posse passa na tela. A pessoa que existe no servidor só
  aparece para o workspace em que é ou já foi membro; quem saiu também aparece na busca por e-mail,
  para o provedor reativar em vez de duplicar. Conta que já existe no servidor só entra se o
  workspace provou o domínio do e-mail (#709), senão qualquer dono puxaria a conta de quem é de
  outro lugar. Quem vem do provedor não tem senha que funcione aqui e entra pelo SSO; a conta
  criada por este provedor entra pelo SSO dele sem a pessoa ligar (#688). O Entra manda
  `{path:"active", value:"False"}` e o Okta `{value:{active:false}}`. Grupos são setores; remover
  com filtro no caminho é `members[value eq "id"]`, e o setor fica (agentes e regras moram nele),
  só sem as pessoas do provedor.
- `rotas/sso.ts` recebeu `/api/sso/*` (o `rotasSso` de `rotasSso.ts`, que agora guarda só
  `SEGREDO_SSO` e `workspacesDoDominio`; ADR 0046, #688, #708, #712): quem o provedor confirma
  (OIDC ou SAML) entra no workspace pela identidade já ligada (origem e sujeito), ou só pelo
  e-mail de um domínio que o workspace provou: conta criada por este SSO (ou pelo SCIM dele) entra,
  conta que já existia sem ligação é recusada (a pessoa liga com a senha) e conta nova é criada se
  o provisionamento estiver ligado; depois vira membro, e os grupos do provedor viram cargos e
  setores. A ligação só vale enquanto o domínio da conta for deste workspace. Ligar o SSO na
  própria conta é da pessoa logada (senha e 2FA já passaram), membro, com e-mail de domínio
  provado, e só por POST da tela (cookie de sessão Lax e `Sec-Fetch-Site`), porque quem controla o
  provedor afirma qualquer e-mail; o e-mail do provedor tem de ser o da conta. O login fica preso
  ao navegador que começou: no OIDC o state vai num cookie (um por login, para duas abas não se
  cancelarem); no SAML o RelayState leva um segredo que também vai num cookie, e o ACS só aceita a
  resposta quando os dois batem, então resposta empurrada para o navegador de outra pessoa cai
  (login CSRF). O POST do provedor SAML é entre sites, então esse cookie é SameSite=None e Secure;
  em HTTP puro, sem SameSite, só para uso local. Há um cliente SAML por workspace, refeito quando os
  ajustes mudam, e o metadado do broto não depende do provedor. A descoberta diz qual workspace
  atende o e-mail antes de mandar para o SSO, e um só começo serve aos dois protocolos.
- `rotas/github.ts` (`/github-app/*` do workspace e `/api/github-app/:ws/webhook`), que era o
  `rotasGithubApp` de `githubApp.ts` (o resto do módulo fica lá: manifest, JWT, assinatura e as
  constantes): o token de instalação (cerca de 1 hora) é gerado sob demanda e guardado só em
  memória, e pedidos ao mesmo tempo dividem uma emissão só. A tela manda o manifest num formulário;
  o GitHub volta com o código, que vira credenciais no cofre. Depois de instalar, a volta só vale
  se o GitHub confirmar que a instalação é deste app. Testar emite o token e lista os
  repositórios, sem o token sair do servidor; desconectar pede ao GitHub a remoção da instalação e
  apaga as credenciais. O webhook não tem sessão: limite por IP, teto de corpo, um rastro de recusa
  por minuto por workspace, só vale com assinatura HMAC certa (sem ela, 401 e rastro) e uma entrega
  assinada reenviada não vale de novo. Instalar liga as ferramentas do GitHub para os agentes, e
  cada evento vai para as rotinas do GitHub decidirem. A área devolve `{ token, estado }`;
  `criaApp` repassa ao `Contexto` e ao `main.ts` por um objeto que chama o que a área devolveu,
  porque as conexões e o motor precisam dele antes do registro terminar.

### Onde o plano parou (#742)

Todas as áreas do plano e os quatro módulos antigos (`githubApp.ts`, `rotasSso.ts`, `scim.ts`,
`recuperaSenha.ts`) estão em `rotas/`. Em `app.ts` ficam os registros que esta decisão deixa lá:
os middlewares globais (log, limite por IP, cabeçalhos, limite de corpo, trava de disco), a
entrada do workspace (`w.use('*')`), o `app.route('/api/w/:ws', w)`, os 404 em JSON e os arquivos
da web. A regra `rota-fora-da-pasta` deixou de contar esses (ver "A trava") e a catraca dela ficou
vazia. O `app.ts` passava de 800 linhas por causa da montagem das dependências dentro de
`criaApp` (motor, contas de IA, avisos por e-mail e push, Telegram, máquinas, voz, vigia do
GitHub, máquina do time); essa montagem saiu para `montagem/` na #744 (seção abaixo), e ele saiu
da `arquivo-grande`.

Dois detalhes desses registros: o HSTS só vai na resposta quando o `PUBLIC_URL` é https (num
endereço http ele prenderia o navegador num https que não existe); e a volta da SPA (tudo o que não
é arquivo recebe o `index.html`) usa a mesma raiz com o caminho reescrito, porque um caminho
absoluto passado em `path` vira relativo e dá 404.

### A montagem das dependências em `montagem/` (#744)

`criaApp` só compõe. O que ele montava por dentro foi para `apps/server/src/montagem/`, um
arquivo por parte, cada um com uma função `cria...` que recebe o que usa:

- `contasIa.ts`: as chaves em memória (`criaChaves`) e a escolha da conta de IA de cada chamada
  do motor. A chave de cada conta só fica em memória, para o motor escolher na hora. Conta
  removida ou pausada não conta; com todas pausadas, vale o caminho antigo (chave do cofre ou
  login da máquina). Conta por login (Claude Code, Codex sem chave) não tem chave: vale a pasta
  dela. O texto cru do provedor vai só para o log do servidor, cortado, porque é o que explica um
  "acesso recusado". Antes de marcar uma conta Claude por login como recusada, o próprio `claude`
  confere se o login caiu mesmo; se ele diz que está logado, foi falha de momento. O endereço da
  primeira conta local ativa vence o segredo antigo `OLLAMA_URL`.
- `motor.ts`: as conexões com apps, o motor, os ganchos da gestão e a ligação de uma conexão.
  MCP por HTTP não alcança a rede interna (#527): só o que o dono do servidor liberou e, com o
  servidor só nesta máquina, o próprio localhost; a porta do próprio broto fica de fora (#702).
  Conta compatível com OpenAI confere o IP resolvido a cada chamada e a cada redirecionamento. O
  motor nasce antes do e-mail, e o aviso dele passa pelo mesmo caminho (`avisaDoMotor` em
  `criaApp`).
- `maquinas.ts`: a central de máquinas e a máquina do time. Assumir a tela é poder fazer tudo o
  que o agente faz nela: só quem decide os pedidos dele ou gerencia as máquinas. Devolver a tela
  com um pedido de ajuda aberto faz o agente seguir. Numa VPS, "Este servidor" liga sozinho na
  primeira vez que um agente trabalha ("nenhuma" nos ajustes desliga isso), e a primeira ação
  espera a ligação para não dar "desligada".
- `avisos.ts`: e-mail e push para quem pediu, fora do silêncio (que atravessa a meia-noite). Arquivo
  que saiu de uma conversa vai só para quem está nela (#675); a visibilidade é a mesma das rotas e
  do `/eventos` (#698), e na dúvida não manda. O app de celular recebe pelo push do Expo, o
  navegador por Web Push; inscrição que o serviço diz estar morta é apagada.
- `telegram.ts`: o que chega no bot entra pelas rotas do app, como a pessoa, com o token dela.
- `voz.ts`: o motor de voz do workspace; o modelo local só lê WAV PCM.
- `github.ts`: o vigia e a entrega dos fatos do GitHub às rotinas (a chave segura a repetição
  entre o webhook e o leitor) e as ferramentas do app do GitHub: uma conexão só por workspace,
  para todos os agentes, como uma conexão nova (escrita pede ok).
- `travaDeDisco.ts`: com o disco quase cheio, para os agentes e os processos que gravam no disco
  do servidor antes que uma gravação falhe pela metade, e volta sozinha quando há espaço.
- `uso.ts`: preço, gasto do mês e a validação da organização dos agentes.

As partes se chamam por funções passadas na montagem, não por import entre si; o que nasce depois
(o `avisa`, o motor para as máquinas) entra como função que só é chamada depois de `criaApp`
terminar.

## Consequências

- Função nova no servidor: um arquivo em `rotas/`, `bun run rotas`, e o diff de `app.ts` fica
  vazio. Dois agentes com áreas diferentes só se encontram no `indice.ts`, uma linha cada, gerado e
  fácil de refazer num rebase (`bun run rotas`).
- Comentário não vai junto quando um trecho muda para arquivo novo: o nome melhora ou o porquê vem
  para este ADR (ou para o ADR da área).
- Quem move uma área move o código como está, sem reescrever a lógica: outros agentes mexem em
  `app.ts` ao mesmo tempo, e o rebase deles fica fácil quando o trecho só mudou de lugar.

## Plano para o resto de `app.ts`

Uma área por PR, primeiro as de prefixo próprio e poucos ajudantes, depois as que pedem tirar
algo de `criaApp` antes:

1. Prefixo próprio e só o `Contexto` de hoje: tarefas, rotinas, entregas, resumo de volta, convites,
   Web Push, provedores e segredos, uso e auditoria, pessoas do time.
2. Pedem um ajudante a mais no `Contexto` (um commit para o ajudante, outro para a área):
   habilidades e gravações (o esquema de habilidade é usado também nas aprovações), máquinas (a
   central de máquinas e a nuvem), contas de IA e logins do Claude (as chaves em memória), conexões
   com apps (`apps`), voz e reuniões (o motor de voz e a agenda), equipe (setores e cargos).
3. As que têm relógio ou devolvem algo para o `main.ts` (mensagens agendadas, enquetes, reuniões
   começando, domínios do SSO, GitHub): a área passa a exportar também a tarefa de fundo, e o
   registro devolve as tarefas para o `criaApp` repassar.
4. Por último, o miolo que depende de tudo: conversas e mensagens, execuções e aprovações, agentes,
   caixa e início, tempo real (`/eventos`).
5. Os módulos antigos de rotas (`githubApp.ts`, `rotasSso.ts`, `scim.ts`, `recuperaSenha.ts`)
   viram áreas com a mesma assinatura.

No fim, `criaApp` monta as dependências, os middlewares globais e o `Contexto`, e chama
`registraRotas`.

## O servidor da demonstração por área (#744)

O servidor da demonstração (`apps/web/src/demo/servidor.ts`) responde no navegador como o servidor
de verdade. O `switch` das rotas de workspace dele saiu para um arquivo por área em
`apps/web/src/demo/rotas/<area>.ts`, com os nomes das áreas de `apps/server/src/rotas` onde há
uma correspondente (alguns casos ficam juntos numa área, como setores e cargos em `equipe` e a
agenda em `reunioes`). Cada arquivo exporta `rotas(p)`, com um `switch` só dos casos dele, e devolve
`undefined` para o que não é dele; `bun run rotas` gera também `demo/rotas/indice.ts`, conferido no
mesmo teste. O estado que só uma área usa (o token de SCIM, o segredo do SSO, as preferências) foi
junto para o arquivo dela.

O porquê dos comentários que saíram: a demonstração não sai para a rede (projeto e repositório de
exemplo fixos, a VPS "sobe" em segundos, as agendadas ficam na memória e não são enviadas); não tem
IA nem caixa de entrada (o pedido faz as vezes do evento, e as respostas das reuniões vêm das notas
de exemplo); repete as regras do servidor sem SQL (as respostas sem escolha da ADR 0086, a curadoria
da memória sem modelo); a agenda já vem ligada com o dia de hoje e o aviso da daily aparece uma vez.

O resto do `servidor.ts` da demonstração saiu em seguida, por responsabilidade: `estado.ts` (os
dados em memória e as constantes), `gestao.ts` (a gestão do braço direito em memória, a mesma do
motor, com antes e depois no histórico), `criadores.ts` (as funções que criam agentes, conversas,
mensagens, tarefas e o resto, e o `EventSource` de mentira que entrega os avisos), `execucao.ts` (os
agentes trabalhando, com a mesma política de autonomia e a mesma vida dos pedidos entre agentes do
motor), `planeja.ts` (o que cada agente responde) e `semente/` (os dados de exemplo em cinco
partes: time, conhecimento, conversas, produto e trabalho). O `semeia` do `servidor.ts` só chama as
partes em ordem, e cada parte recebe o que as anteriores criaram e devolve o que as seguintes
usam. No `servidor.ts` ficaram o `logado` (que só o `trata` muda), a reunião de exemplo, o agendador
e o `trata`. Na demonstração qualquer código de 6 números serve, mas sem código ela pede como o
servidor (#597); as ferramentas dos apps são de exemplo, porque não há servidor MCP, e só a definição
com impressão vale como leitura, como num servidor de verdade.
