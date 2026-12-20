# Migrações do banco: subir e voltar

As migrações ficam em `packages/db/src/migracoes.ts` (as mais novas em `migracoesRecentes.ts`, para o arquivo grande não crescer), em SQL puro, e rodam na subida do servidor, em ordem, cada uma numa transação. A versão aplicada fica em `PRAGMA user_version`. Nunca edite uma migração que já saiu: crie a próxima.

## Subir

Ao abrir o banco, o servidor aplica sozinho o que falta. Se uma migração falha, a transação volta e o banco fica na versão anterior.

## Voltar

As migrações só andam para frente (não há "desfazer" em SQL). A volta é restaurar a cópia feita antes de subir:

1. Pare o servidor.
2. Faça a cópia: `sqlite3 broto.db "VACUUM INTO 'broto.antes.db'"` (ou copie `broto.db` com o servidor parado).
3. Instale a versão nova e abra o servidor. Ele migra sozinho.
4. Se algo der errado: pare o servidor, volte a versão anterior do app e copie `broto.antes.db` por cima de `broto.db` (apague `broto.db-wal` e `broto.db-shm`).

O que se escreveu depois da subida se perde na volta. Por isso a cópia vem antes.

## Testes

`packages/db/src/migracoes.test.ts`, que o CI roda junto com `bun test`:

- cria um banco na versão 1 com dados de exemplo inventados e sobe uma migração por vez, conferindo as contagens a cada degrau, a integridade e as chaves estrangeiras;
- abre um arquivo antigo pelo `Banco` e confere que os dados continuam, e que reabrir não reaplica nada;
- faz a cópia antes de subir, restaura e confere que o banco volta idêntico e sobe de novo.

Toda migração nova já entra nesses testes sozinha. Quando ela mudar o sentido de uma coluna antiga, ajuste a exceção em `confere`.

## Índice por posição

A posição na lista é o número da migração (o valor de `PRAGMA user_version` depois dela). As que não aparecem aqui não têm rótulo: leia o SQL. Migração nova entra no fim de `MIGRACOES_RECENTES`, e a linha dela entra aqui.

| Nº | O que fez | Origem |
| -- | --------- | ------ |
| 20 | Renome do agente principal de "Lia" para "Seiva", só onde ainda usava o nome antigo | #41 |
| 21 | Contas de IA; a credencial fica em `segredos` (nome `conta-ia:<id>`), aqui só o rastro | #140, ADR 0028 |
| 25 | Gravar tarefa e habilidade proposta; o bruto expira em 24 horas | #277, ADR 0031 |
| 26 | Cartão nativo na Conversa: o servidor guarda o que desenhou e o que cada ação fez | #285, ADR 0032 |
| 27 | Canais: arquivar de verdade e como cada agente responde | #196 |
| 30 | Uso por modelo e conta: o cérebro de cada execução, guardado na hora, e a versão da tabela de preço | #288 |
| 31 | Rastro: o que iniciou a ação; eventos antigos ficam "não registrado" | #317 |
| 32 | Segurar para aprovar: ação irreversível, método e tempo seguro | #199 |
| 33 | Resumo de volta: última visita por dispositivo e o que a pessoa dispensou | #293 |
| 34 | Estado do servidor: última cópia, versão instalada e quando mudou | #479 |
| 35 | Escopo da Conversa: reduções por conversa e agente; `anterior` serve ao desfazer | #294 |
| 36 | Notas de versão vistas por pessoa | #480 |
| 37 | 2FA: o último passo TOTP aceito, para recusar o mesmo código de novo | #577 |
| 38 | SSO: conta ligada ao SSO de um workspace e domínio provado por DNS | #688, ADR 0046 |
| 39 | Preferências do Broto por pessoa, valem em todos os workspaces | #788 |
| 40 | A "Conversa rápida" do notch: uma por pessoa e workspace, achada por marca e não por título | #783 |
| 41 | Aparência por agente: chapéu e cor livre, além da cor e da expressão que já eram do agente | #910 |
| 42 | Cor do chapéu (ids do mascote: natural, grafite, azul, rosa, verde) e cores e rostos novos do mascote | #917 |
| 43 | Aparência só por agente: o que a pessoa tinha em `broto_prefs` (chapéu, cor do chapéu, rosto, cor) passa para os agentes dos workspaces em que ela é dona e ainda estão no padrão; depois sai das prefs | #917 |
| 44 | O app só oferece os chapéus nenhum, natal e bruxa: os outros gravados viram nenhum | #917 |
| 45 | Quando a pessoa devolveu a tela de um agente, por máquina e agente: o motor relê a tela depois | #651 |
| 46 | O Broto segue o mascote à risca: sem preferências por pessoa, sem cor livre e sem cor de chapéu | |
| 47 | Conta de IA fixa por agente; nula: automática pela ordem | ADR 0029 |
| 48 | A resposta da pessoa a uma pergunta do agente (ferramenta perguntar) | |
| 49 | Por que uma conta de IA parou, para a tela dizer (acesso recusado, limite) | |
| 50 | Integrações: apps de fora que escrevem nos canais com o próprio token | ADR 0057 |
| 51 | Busca nas mensagens do workspace: índice de texto que acompanha a tabela | ADR 0067 |
| 52 | Arquivos que a pessoa manda nas conversas; o conteúdo fica no disco | ADR 0068 |
| 53 | Conversas pelo Telegram: cada chat ligado a uma pessoa e a um agente | ADR 0071 |
| 54 | Vigias: o agente volta quando algo acontece (um processo termina, um link é chamado) | ADR 0080 |
| 55 | Trabalho em segundo plano: não ocupa o agente para as mensagens que chegam | ADR 0084 |
| 56 | Inscrições de Web Push: uma por aparelho, presa à pessoa; sai junto com a conta | #478 |
| 57 | Provas do trabalho na tarefa: prints, vídeo, estados e a saída da verificação | |
| 58 | O que uma importação de time trouxe: diz à próxima o que ela criou e se mudou | |
| 59 | Reações nas mensagens: um emoji por autor e mensagem, pessoas e agentes | |
| 60 | O segredo do endereço do webhook passa a ficar só como hash (o texto antigo é trocado no começo) | |
| 61 | Mensagens agendadas: a pessoa escreve agora e o servidor envia no horário, como ela | |
| 62 | Cabeçalhos extras das conexões com apps: os nomes ficam aqui, os valores no cofre | |
| 63 | Reuniões transcritas: as notas e o resumo da pessoa, e os trechos do que foi dito | |
| 66 | Notas, série, tarefas, versões das notas e dicionário de voz nas reuniões | |
| 67 | `MIGRACAO_ZELADORIA` (em `zeladoria.ts`) | |
| 68 | `MIGRACAO_PASTAS` (em `zeladoria.ts`) | |
| 69 | Páginas: coluna `sempre` | |
| 70 | `MIGRACAO_ANEXOS` (em `anexosDaHabilidade.ts`) | |
| 71 | `MIGRACAO_VEREDITOS`: autoria e vereditos do verificador independente por PR | #748, ADR 0156 |
| 72 | `MIGRACAO_PEDIDOS_VERIFICACAO`: pedidos de verificação que o broto fez, um por patch-id | #748, ADR 0156 |
