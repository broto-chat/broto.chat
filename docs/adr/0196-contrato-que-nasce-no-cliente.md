# 0196. Contrato que nasce num projeto de cliente já vem com as regras de qualquer base

- Status: aceito
- Data: 2026-12-21
- Relacionados: 0087 (contrato do projeto), 0091 (correção vira regra), 0159 (forma do código)

## Contexto

Num projeto de cliente, o `broto.json` nasce quando um agente usa `adicionar_regra` pela primeira
vez (ADR 0091). Até aqui ele nascia vazio, só com a regra pedida. O que deixou o broto.chat
confiável para muitos agentes (sem `any`, sem checagem desligada, sem `setTimeout` com 0, sem TODO
solto, sem `console.log` solto, sem comentário novo) vale em qualquer base de código, e o cliente
precisaria descobrir cada uma sozinho, uma correção por vez.

## Decisão

1. **O contrato nasce com as regras de qualquer base.** Quando `adicionar_regra` cria o `broto.json`,
   ele já traz, além da regra pedida, as regras de `regrasIniciais` (`packages/tipos/src/contratoInicial.ts`),
   cada uma com padrão, arquivos, mensagem de como corrigir e exemplos. Contrato que já existe não muda.
2. **Adaptadas à linguagem do projeto.** O motor lista as extensões dos arquivos do repositório
   (`git ls-files`, versionados e ainda fora do git) e só entra a regra que entende aquela linguagem:
   - TypeScript: as seis (`sem-any`, `checagem-desligada`, `timer-zero`, `console-solto`,
     `todo-sem-dono`, `sem-comentario`).
   - JavaScript: as mesmas, sem `sem-any`.
   - Python, Ruby e Go: `checagem-desligada` (com `type: ignore`, `noqa`, `pylint: disable`,
     `rubocop:disable` e `nolint`) e `todo-sem-dono`.
   - Rust, Java, Kotlin, Swift, C#, C, C++, Scala, Dart e PHP: `todo-sem-dono`.

   Testes ficam fora das regras de forma (`*.test.*`, `*.spec.*`, `*_test.*`, `test_*.py`), e
   `console-solto` deixa de fora `scripts/` e `bin/`, onde imprimir é o trabalho. Nas outras
   linguagens, `sem-comentario` não entra de saída: diretivas como `//go:build`, `#!` e `# -*- coding`
   são comentário para a regex e não para o compilador. O agente acrescenta a regra da linguagem com
   `adicionar_regra`, com exemplos que cubram as diretivas, quando a pessoa pedir.
3. **Não quebra o projeto no primeiro dia.** Toda regra que nasce entra com a catraca adotando o que
   já existe, como `--adotar` (0087): só caso novo barra, e arquivo novo começa do zero. Antes de
   gravar, o motor roda a prova dos exemplos de cada regra no git do agente; a que não prova o que
   diz ali (um git com outra regex) fica de fora, e o agente recebe quais. Nenhum portão nasce: o
   broto não adivinha como o projeto testa.
4. **Automático ao nascer, aprovado no PR.** A alternativa era o agente oferecer as regras e a
   pessoa aprovar antes. Escolhemos automático porque o nascimento do contrato já é uma decisão da
   pessoa (ela pediu para virar regra, e `adicionar_regra` tem risco alto), porque o contrato e a
   catraca chegam num PR que a pessoa revisa (nos níveis 0 e 1 quem junta é ela, e arquivo de
   contrato nunca junta sozinho, 0092), e porque com a catraca nada que já existe quebra. Oferecer
   seria mais uma pergunta, com resposta quase sempre sim, e agentes tendem a pular a oferta. O
   agente diz na resposta quais regras vieram e quantos casos antigos foram adotados; tirar uma é
   apagar a regra no PR.

## Consequências

- O primeiro PR de contrato de um cliente fica maior: seis regras e uma catraca com os casos de hoje.
- As regras de base e as do broto.chat são parecidas, mas não iguais: as daqui conhecem as pastas
  do monorepo; as de base conhecem só extensões.
- Linguagem nova entra em `EXTENSOES` e no molde da regra, com exemplos, e o teste roda a prova de
  todas no git de verdade.
