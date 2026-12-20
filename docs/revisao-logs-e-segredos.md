# Revisão de logs e erros: segredos fora do registro (#224)

Data: 13/12/2026. Escopo: tudo que escreve em `console.*` no servidor, no motor, na máquina e no banco. Base: ADR 0011 e `packages/tipos/src/logSeguro.ts`.

## O que existe

- Redação: `redige`, `descreveErro`, `argsSemSegredo` e `urlSemSegredo` (testes em `packages/tipos/src/logSeguro.test.ts`).
  - `redige` troca por `[oculto]`: usuário e senha de endereço, `Bearer` e `Basic`, `chave=valor` com nome sensível, token pessoal `brt_`, token de máquina `bm_` e chaves de provedores por prefixo conhecido. Tudo que vai para `console.error` passa por ela.
  - `urlSemSegredo` (auditoria de conexão): tira usuário e senha, esconde trecho do caminho com cara de token (20 ou mais caracteres, com letra e número) e o valor de todo parâmetro; o nome do parâmetro fica, também passado por `redige`.
  - `argsSemSegredo` (auditoria de comando): esconde o valor depois de opção sensível (`--token x`, `--access-token=x`) e de `CHAVE=valor` sensível.
  - Tudo roda em tempo linear com entrada longa: o esquema do endereço só começa no início de uma palavra, e o nome da opção é separado no primeiro `=` e testado à parte, sem regex com quantificadores vizinhos (o CodeQL acusou retrocesso quadrático numa versão anterior).
- Log estruturado do servidor com campos sensíveis em `[oculto]` e caminho sem token de gatilho, convite e MCP (`docs/observabilidade.md`).
- Erro de conta de IA: o texto bruto do provedor só vai ao log, por `redige`; no chat vai só a mensagem curta.
- CI: `bun audit --audit-level=high` falha com vulnerabilidade alta conhecida (job `auditoria`).

## O que achei (22 chamadas de `console.*` revisadas)

- `packages/motor/src/motor.ts` (fila e tarefa atrasada): escreviam `e.message` cru. Agora passam por `descreveErro`.
- `apps/maquina/src/main.ts`: o `log` da máquina escrevia a mensagem crua. Agora passa por `redige`.
- As demais são texto fixo, porta, caminho de dados ou já passam por redação.

## Trava

`scripts/logsSemSegredo.test.ts` varre servidor, motor, máquina e banco: `console.*` com texto montado (`${...}`, `.message`, erro cru) sem redação falha o `bun test`. Sem a correção acima o teste falha nas três linhas; com ela passa.

## Fica de fora desta revisão

Cofre, sessões e permissões já foram revisados PR a PR (SSO e SCIM no #688, #709 e #708; escopo da caixa no #277; SSE no #257). Uma auditoria própria do cofre continua aberta na #224.
