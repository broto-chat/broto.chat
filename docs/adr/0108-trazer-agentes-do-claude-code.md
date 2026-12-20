# 0108. Trazer agentes do Claude Code

- Status: aceito
- Data: 2026-12-15
- Relacionados: 0099 (trazer e levar o time), 0101 (habilidades por link do GitHub)

## Contexto

Quem desenvolve com o Claude Code costuma ter, no próprio repositório, subagentes em
`.claude/agents/*.md`, skills em `.claude/skills/*/SKILL.md`, comandos de barra em
`.claude/commands/*.md` e um `CLAUDE.md` com as regras do projeto. É o time que essa pessoa já
montou. Para testar o broto, ela teria de recriar cada um à mão.

## Decisão

1. **O projeto vira um pacote de time.** `pacoteDoClaudeCode` (em `packages/tipos`, puro) monta um
   `broto.time` versão 1: subagente vira agente (nome do frontmatter, `description` como função,
   corpo como instruções), skill vira habilidade, comando de barra vira habilidade com o mesmo nome
   (`$ARGUMENTS` vira "o que a pessoa pediu"), e o `CLAUDE.md` da raiz vira uma página do cérebro do
   time. O pacote passa pela mesma prévia e importação de qualquer time: nada é criado antes de a
   pessoa conferir, e importar de novo atualiza o que veio.
2. **Duas portas.** O link de um repositório do GitHub (o servidor lê só os caminhos de `.claude/`,
   o `CLAUDE.md` da raiz e o `.mcp.json`, até 300 arquivos, pelo mesmo leitor das habilidades por
   link) ou a pasta do projeto escolhida no computador (o navegador lê só esses arquivos; o resto do
   projeto não sai da máquina).
3. **O que não tem equivalente fica dito.** A lista de ferramentas e o modelo de cada subagente, os
   servidores MCP do `.mcp.json` e as permissões e ganchos do `settings.json` aparecem em "não vem",
   com onde ajustar aqui (Acesso, Cérebro, Apps, Autonomia).

## Consequências

- Um repositório com subagentes vira um time no broto em dois cliques, com a prévia no meio.
- Os agentes chegam com o provedor escolhido na importação; tools e modelo de cada um se ajustam
  depois, agente por agente.
- O filtro de caminhos (`caminhoDoClaudeCode`) confere segmento por segmento, sem expressão regular
  sobre o texto de fora, e recusa caminho com mais de 300 caracteres: caminho comprido ou malicioso
  não trava a leitura.
