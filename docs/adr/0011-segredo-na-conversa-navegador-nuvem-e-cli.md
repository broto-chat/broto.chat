# 0011. Segredo pedido na conversa, navegador por dentro, VPS na nuvem e o comando broto

- Status: aceito
- Data: 2026-12-10

## Contexto

O ADR 0010 deixou quatro pontas: o agente não tinha como pedir um login ou uma chave que faltava
sem que a senha passasse pela conversa; ele só via o navegador pela foto da tela; a máquina "na
nuvem" era só um cartão; e instalar exigia conhecer o monorepo.

## Decisão

**Pedir um segredo é uma aprovação que se responde digitando.** A ferramenta `cofre_pedir` tem
`pedePessoa`: sempre para, mesmo com "sempre permitir" ou com a regra de aprovação desligada. O
cartão de aprovação, quando a ferramenta é `cofre_pedir`, troca "Permitir" por campos (usuário e
senha, ou o valor da chave) e "Guardar no cofre". O valor vai no mesmo pedido que decide a
aprovação, é cifrado e guardado com acesso só para quem pediu; a conversa, o histórico e o modelo
nunca o recebem. Reaproveitar a aprovação dá de graça a espera da execução, a caixa de entrada e
o recusar. O grupo `cofre` passa a vir com "ler" (ver os nomes e pedir); usar continua em
"escrever".

**O navegador também é lido por dentro.** O Chrome do agente abre com
`--remote-debugging-pipe` (sem porta de rede: só o processo da máquina fala com o Chrome, então outros usuários do computador não alcançam o navegador do agente; antes era `--remote-debugging-port=0` em 127.0.0.1). A ordem `pagina` da
máquina usa o DevTools Protocol para ler a aba atual (endereço, título, texto, links, campos) e
para clicar e preencher pelo texto visível, rótulo, placeholder ou seletor. As ferramentas
`navegador_ler`, `navegador_clicar` e `navegador_preencher` devolvem texto, e as duas últimas
também a foto. Mouse e teclado ficam para o que a página não expõe. Senha continua só por
`cofre_digitar`.

**Máquina na nuvem é uma VPS na conta da pessoa.** `apps/server/src/nuvem.ts` define um
`ProvedorNuvem` (criar, IP, apagar) com DigitalOcean e Hetzner. A chave da API fica no cofre
(`DIGITALOCEAN_TOKEN`, `HCLOUD_TOKEN`) sem agente nenhum com acesso. O cloud-init da VPS só roda o
instalador da máquina com `--tela --servico`; remover a máquina apaga a VPS. Exige `PUBLIC_URL`
público. A nuvem do próprio broto.chat entra depois como mais um provedor da mesma interface.

**Instalar é um comando.** O servidor entrega `GET /api/maquina/instalar.sh` (com o próprio
endereço já dentro) e `GET /api/maquina/programa.js` (a máquina num arquivo só, montada com
`Bun.build` na primeira vez). Assim `curl … | sh -s -- --token T` funciona sem pacote publicado.
O token ganhou o prefixo `bm_`, para nunca começar com hífen. `apps/broto` é o comando `broto`
(`iniciar`, `verificar`, `preparar`, `conectar`, `servico`), núcleo do app de computador, e
`scripts/instalar-vps.sh` sobe o broto.chat inteiro numa VPS como serviço.

## Consequências

- Os provedores de nuvem foram testados com respostas simuladas; a primeira VPS de verdade é o
  teste que falta.
- A porta de depuração do Chrome é local, mas outro usuário do mesmo computador conseguiria
  alcançá-la; em máquina compartilhada, prefira contêiner ou VPS. (Deixou de valer com o
  `--remote-debugging-pipe`, #15: não há mais porta. Ver a atualização abaixo.)
- O app de computador com janela vai chamar o `broto` por baixo; macOS e Windows ainda não têm a
  tela dos agentes.

## Notas

- O Chrome fala com a máquina pelos fds 3 (entrada) e 4 (saída), com mensagens JSON separadas por
  byte nulo. A máquina recusa abrir o navegador com `--remote-debugging-port` ou
  `--remote-debugging-address`.
- Preencher um campo usa o setter nativo do `value`, para React e afins perceberem a mudança.
  Depois de clicar ou preencher, a leitura da página tenta de novo uma vez, porque a página pode
  estar trocando.
- Sem área de trabalho (Mac ou Windows rodando "Este servidor", Linux sem Xtigervnc), o Chrome do
  agente roda sem janela, com o perfil dele, e a foto, o mouse e o teclado agem dentro da página,
  sem tocar na tela de ninguém. A foto vale pelo tamanho do próprio PNG, porque o Chrome sem
  janela desconta a barra dele da altura e é nesse tamanho que o mouse clica. As teclas são
  conferidas antes de digitar o texto: tecla desconhecida vira erro sem deixar meio caminho feito.

## Atualização: o texto em dia com o código (21/12/2026)

O que mudou desde a decisão, sem mudar o que ela decidiu:

- **Não há mais porta de depuração.** Desde o #15, o Chrome do agente só fala pelo pipe
  (`--remote-debugging-pipe`), e a máquina recusa `--remote-debugging-port` e
  `--remote-debugging-address`. A consequência sobre outro usuário alcançar a porta não vale mais.
- **Usar o cofre também é leitura.** O `cofre_digitar` passou ao nível "ler" do grupo `cofre` com o
  ADR 0096 (#587): o item já é liberado agente por agente. No grupo, só o `banco_consultar` ficou
  em "escrever".
- **O cloud-init da VPS** roda o instalador da máquina com `--tela --dev --servico`: o `--dev`
  (Node, Python com venv e compiladores) entrou com o computador do agente como Linux de trabalho
  (#563).
- **O comando `broto`** ganhou `doctor` (dados, servidor, `/api/health` e ponte MCP; #66) e
  `segredo trocar` (troca o `BROTO_SECRET` e recifra o cofre; #556), além dos que a decisão lista.
- **O app de computador** (ADR 0020) não chama o `broto`: ele liga o servidor compilado
  (`broto-servidor`) e a máquina compilada (`broto-maquina`). A máquina já tinha tela, mouse e
  teclado no Mac e no Windows desde o modo computador, no mesmo dia desta decisão.
