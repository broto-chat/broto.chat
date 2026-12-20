# O time num arquivo: `broto.time` versão 1

O broto.chat exporta o time de um workspace num JSON aberto, e importa o mesmo arquivo de volta
(neste ou em outro workspace). Qualquer app pode ler e escrever este formato. Os tipos estão em
`packages/tipos/src/time.ts`.

```json
{
  "formato": "broto.time",
  "versao": 1,
  "origem": { "app": "broto", "ref": "id do workspace", "nome": "Nome do workspace" },
  "agentes": [
    {
      "chave": "id na origem",
      "nome": "Lia",
      "funcao": "QA",
      "instrucoes": "Texto livre. Menções a colegas pelo nome: @Rui.",
      "cor": "turquoise",
      "expressao": "heureux",
      "chapeu": "nenhum",
      "principal": false,
      "habilidades": ["chave de uma habilidade"]
    }
  ],
  "habilidades": [{ "chave": "id", "markdown": "---\nname: fluxo-de-pr\ndescription: ...\n---\n# Título\nPassos." }],
  "canais": [{ "chave": "id", "nome": "pr-review", "descricao": "", "agentes": [{ "chave": "id do agente", "sempre": true }] }],
  "rotinas": [
    {
      "chave": "id",
      "nome": "PRs esperando revisão",
      "agente": "chave do agente",
      "instrucao": "O que fazer",
      "canal": "chave do canal, ou null para a conversa direta com quem importar",
      "quando": "*/30 * * * *",
      "em": null,
      "fuso": "America/Maceio",
      "ativa": true
    }
  ],
  "memorias": [{ "chave": "id", "agente": "chave do agente, ou null para o time todo", "titulo": null, "texto": "...", "sempre": false }],
  "deFora": [{ "tipo": "rotina", "rotulo": "nome", "motivo": "por que não veio" }]
}
```

## Campos

- **chave**: o id do item na origem. Liga os itens entre si (a rotina aponta o agente e o canal
  pela chave) e diz a uma nova importação do mesmo arquivo o que ela já trouxe.
- **agentes**: `cor`, `expressao` e `chapeu` usam os valores do Broto (`CORES_BROTO`,
  `EXPRESSOES_BROTO`, `CHAPEUS_BROTO`); valor desconhecido cai no sorteio. `principal` marca o
  agente que coordena o time. O modelo de IA não vai no arquivo.
- **canais**: `sempre: true` quer dizer que o agente responde toda mensagem do canal; senão, só
  quando é chamado.
- **rotinas**: `quando` é cron de 5 campos, `"webhook"` ou `"uma vez"` (com `em`, data e hora ISO).
  `ativa` diz como estava na origem; ao importar, toda rotina chega desligada.
- **memorias**: com `agente`, vai para a memória daquele agente; sem, vira página do cérebro. Com `sempre: true` (só sem agente), a página vira regra do time e entra inteira no prompt de todo agente.
- **deFora**: o que a origem tinha e o arquivo não traz (para a pessoa configurar à mão).

## O que nunca vai no arquivo

Cofre, chaves, contas de IA, conexões de apps, máquinas, mensagens, execuções, uso e auditoria.
Texto que parece senha ou chave chega como `[oculto]` na importação.

## Pacotes de outros apps

Outros gerenciadores de agentes exportam um pacote parecido (`"format": "<app>.bundle"`,
`"version": 1`, com `agents`, `skills`, `channels`, `routines`, `notes`, `todo` e `leftOut`). A
importação traduz esse pacote para `broto.time` antes da prévia: `@apelido` vira `@Nome`, regra
de agenda vira cron quando cabe (horas com minutos diferentes, como 9:00 e 14:30, não cabem), e o que não cabe aparece em `deFora`.
