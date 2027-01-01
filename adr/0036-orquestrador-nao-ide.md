# 0036 — O Aurelium é um orquestrador de agentes, não uma IDE

- **Status:** Aceita
- **Data:** 2027-01-01
- **Substitui:** [ADR 0022](0022-experimentos-melhor-de-n.md) (experimentos). Revoga, na [ADR 0019](0019-realce-textmate-e-temas.md), a parte dos temas importados.

## Contexto

O README prometia "centralizador, orquestrador e IDE leve". A terceira parte foi a que mais cresceu: temas do VS Code importados, `F12`, blame e histórico de arquivo, Sonar com servidor, token e scanner próprios. Cada uma fazia sentido sozinha; juntas, encheram a janela de botões e afastaram o app do que a pessoa dona do produto precisa: acompanhar os agentes, ver o que mudaram, responder de onde estiver e trocar de conta quando uma esgota.

## Decisão

- O app responde a quatro perguntas: **quem está trabalhando, quem precisa de mim, o que mudou e quanto ainda tenho de cada conta**. Funcionalidade nova que não ajude uma delas não entra.
- **Quem abre pela primeira vez consegue usar sem manual.** A tela inicial mostra o mínimo; o resto aparece quando há motivo ou pela paleta de comandos.
- **Saem do app:** Sonar, experimentos (melhor de N), temas do VS Code importados, histórico e autoria do arquivo e "ir para a definição". Quem precisa deles tem o editor de código aberto ao lado.
- **Ficam da revisão de código:** diff, comentário no diff, checkpoints, commit, cópia isolada e PR. É o ciclo "o agente fez, eu confiro, eu peço ajuste".

## Alternativas consideradas

- **Esconder em vez de remover.** O código continuaria pedindo manutenção, tradução e teste. O histórico do git guarda tudo, se algo fizer falta.
- **Recomeçar do zero.** O que dá trabalho num orquestrador (PTY, estado dos agentes, permissões, worktree, checkpoints) já está pronto e testado em Windows e Linux.

## Consequências

- Os dados das funções removidas (`sonar.json`, `sonar-tokens.json`, `experiments.json`, pasta `themes`) ficam na pasta do app, sem uso: o app não apaga o que a pessoa configurou. O token do Sonar continua cifrado; quem quiser se livrar dele apaga o arquivo.
- Um grupo criado por um experimento vira um grupo comum, com as sessões e as cópias intactas.
- Quem usava um tema importado volta ao tema do app.
