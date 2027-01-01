# 0038 — As sessões continuam com a janela fechada, no mesmo processo

- **Status:** Aceita
- **Data:** 2027-01-01
- **Relacionada:** muda, na [ADR 0006](0006-persistencia-json-sem-daemon.md), "os processos morrem com a janela"; adia a [ADR 0026](0026-core-em-processo-proprio.md) (core em processo próprio).

## Contexto

Usar o app pelo celular só faz sentido se o agente continua rodando longe do computador. Hoje, fechar a janela encerra todos.

## Decisão

- Uma opção, **desligada por padrão**: fechar a janela fecha só a janela. O processo principal do Electron, que já é dono dos terminais, fica vivo com um ícone ao lado do relógio.
- A janela é **destruída**, não escondida: a memória da interface é devolvida. Abrir de novo recria a tela a partir do histórico que o core guarda.
- Ligar o acesso pelo celular liga esta opção junto; a pessoa pode desligá-la.
- **Encerrar** de verdade está no ícone e em Preferências → Celular, com a confirmação de sempre se houver agente rodando.

## Alternativas consideradas

- **Core em um serviço separado (ADR 0026).** Sobreviveria também à queda e à atualização do app, ao custo de instalação, versão e IPC próprios nos dois sistemas. Fica para quando isso fizer falta.
- **Esconder a janela.** Mais simples, mas manteria a memória da interface ocupada o dia todo.

## Consequências

- As sessões **não** sobrevivem à queda do app, à atualização dele nem a desligar o computador. A conversa é retomada ao abrir de novo ([ADR 0030](0030-sessao-retoma-a-conversa.md)).
- Em ambientes Linux sem área de ícones, abrir o app de novo traz a janela de volta.
