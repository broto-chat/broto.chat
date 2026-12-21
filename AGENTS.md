# Notas para agentes de código

> Nota de renome (10/12/2026, #41): o agente principal do produto, antes chamado Lia, passou a se chamar Seiva, para não confundir com a Lia da equipe de desenvolvimento. O histórico abaixo foi mantido como estava.

Leia antes de mexer. Vale para qualquer agente (Claude Code, Codex, etc.).

## Comandos

`bun install` · `bun run dev` · `bun test` · `bun run typecheck` · `bun run lint` · `bun run verificar`. Antes de concluir: `bun run verificar --portoes` passando (roda lint, tipos, testes, fronteiras e segredos, mais as regras).

## Como corrigimos (o contrato do projeto, ADR 0087)

O `broto.json` na raiz é o contrato: portões que definem "pronto" e regras que rodam sempre, com catraca (o número de casos antigos só cai; arquivo novo começa do zero). A ordem de investimento é: código e checagens, depois verificação (provas rodando), depois um pouco de texto, e revisão humana por último.

- **Correção vira checagem.** Recebeu a mesma correção duas vezes? Ela vira uma regra no `broto.json` (padrão, arquivos e a mensagem de como corrigir) ou some de vez por uma API melhor. Não vira mais uma linha aqui.
- **Limpou um caso antigo?** Rode `bun run verificar --descer` e mande o `broto.catraca.json` no mesmo PR.
- **Regra nova num código que já tem casos:** `bun run verificar --adotar <id>`. A catraca dela aparece no diff.
- **Tela mexida leva prova.** `bun run prova --funcao <id>` tira os prints (claro e escuro, computador e celular) e acusa erro no console. Tela nova entra em `docs/mapa-de-funcoes.json`, o vocabulário comum: chame cada tela pelo nome de lá.
- **Nada de markdown ou nota que ninguém pediu, e nada de comentário no código** (regra `sem-comentario`). O porquê vai no ADR; o código não cita ADR para se justificar.
- **Não contorne a causa** (setTimeout com 0, desligar o lint ou o typecheck, any). O agente seguinte copia o contorno.

## Regras

- **Inglês em tudo (ADR 0199):** interface (com i18n, inglês padrão e `pt-BR` como tradução), documentos, ADRs e código novo. A migração do que ainda está em português vai em PRs pequenos; até ela acabar, nomes dentro de um pacote ficam consistentes entre si.
- **Estilo:** 2 espaços, aspas simples, sem ponto e vírgula (Biome).
- **Variáveis de ambiente só em `packages/config`** (regra `env-so-no-config`).
- **Cores e fontes só de `packages/tokens`** (regra `cor-so-por-token`). Ouro nunca é cor de texto sobre fundo claro.
- **Testes sem rede e sem banco externo.**
- **Uma decisão de arquitetura = um ADR** em `docs/adr/`, numerado, nunca apagado (substituído por outro).
- **Commits curtos**, no formato `tipo(escopo): o que mudou` (feat, fix, chore, docs, test, refactor, ci).
- **Componentes próprios em toda tela** (regra `controle-nativo`).
- **Texto como o broto escreve:** curto, direto, sem travessão (regra `sem-travessao`), no máximo uma pergunta por vez. Agente tem nome de gente (Lia, Tutu, Max); o cargo vai em "função". Ver `docs/marca-e-escrita.md`.
- **Código nosso.** Concorrentes são referência de experiência, nunca fonte de código ou arquivo. Commits e PRs não citam concorrentes pelo nome.
- **Autoria:** tudo que vai ao GitHub (commits e PRs) leva co-author do Claude, e somente dele (`Co-Authored-By: Claude ...`). Nenhum nome de agente como autor ou co-autor. Não reescrever o histórico antigo. O CI confere isso e o formato do título do PR e de cada commit (`bun scripts/regras-do-pr.ts`, passo "regras do PR").
- **Teste o fluxo, não só os testes:** caminhos em `docs/como-testar.md`. Nunca digite a senha de alguém.

## Fronteiras entre pacotes

Cada app ou pacote só importa o que está na linha dele. O CI confere com `bun scripts/fronteiras.ts`.

| Quem | Pode importar |
| --- | --- |
| `packages/tipos`, `packages/tokens` | nada do repositório |
| `packages/mascote` | tipos (motor do mascote copiado e o comportamento do Broto) |
| `packages/config` | tipos |
| `packages/db` | tipos, config |
| `packages/motor` | tipos, config, db |
| `apps/server` | tipos, config, db, motor, tokens |
| `apps/web` | tipos, tokens, mascote (nunca server, db, motor ou config) |
| `apps/mobile` | tipos, tokens, mascote (o app de celular fala com o servidor só pela API) |
| `apps/desktop`, `apps/maquina` | tipos, config |
| `apps/broto` | maquina, tipos, config |

Pacote nunca importa app. Ler o `package.json` (versão) vale em qualquer lugar. Exceção só com motivo e issue, na lista `EXCECOES` do script.

Dentro de um app, a pasta diz o que o arquivo pode importar (`REGRAS_DE_PASTA` no mesmo script, com catraca em `broto.fronteiras.json`; ADR 0157): função não importa outra função, primitiva não importa cliente nem função, `comum/` (o que mais de uma função usa) não importa função, a casca só acha as funções pela lista gerada (`bun run funcoes`), o processo principal do app de computador não importa o preload, e arquivo de domínio dos tipos não importa o `index.ts`. Limpou um caso antigo? `bun scripts/fronteiras.ts --descer`.

Dependência nova precisa de licença compatível com a AGPL-3.0 (`bun scripts/licencas.ts`) e de justificativa na issue.

PRs do Dependabot (`.github/dependabot.yml`): toda segunda, um PR agrupado com as minor e patch do `bun.lock` (major fica de fora e sobe à mão, com issue), um com as ações do GitHub e, por mês, o da imagem Docker. Versão nova só entra depois de alguns dias publicada (7 no Bun, 3 nas ações e no Docker); correção de vulnerabilidade não espera. Eles seguem o fluxo de qualquer PR: CI inteira verde (test, typecheck, lint, auditoria e licenças), o QA confere as notas de versão do que subiu e faz o squash. Se quebrar algo, o PR fica fechado e vira issue para o dono da área.

## Onde ler antes

- `docs/produto.md`: princípios, cores por papel, estrutura das telas e o Broto vivo.
- `docs/marca-e-escrita.md`: a marca, o mascote e como o produto escreve.
- `docs/como-testar.md`: do teste automático ao app de computador.
- `docs/adr/`: o porquê de cada decisão.
- `docs/pesquisa/`: concorrentes e agentes sempre ligados.
- `docs/conectores.md`: antes de pôr ou mudar um app do catálogo.
