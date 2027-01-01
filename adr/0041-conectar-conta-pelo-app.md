# 0041 — Conectar uma conta pelo app, com o login do próprio agente

- **Status:** Aceita
- **Data:** 2027-01-01
- **Relacionada:** [ADR 0037](0037-contas-por-provedor.md) (contas por provedor)

## Contexto

Num computador novo, a pessoa precisava instalar o agente pelo terminal, criar a conta no app, abrir uma sessão e fazer o login dentro dela. O esperado é um botão que abre a autorização no navegador.

## Decisão

- **Conectar conta** roda o login do próprio agente (`claude auth login`, `codex login`) na pasta da conta. Ele abre o navegador; o app mostra o passo, o link e um campo para o código, quando a página dá um.
- **O app não é um cliente OAuth.** Não há autorização em nome do Aurelium, e o login fica onde o agente o guarda. O app só confere se o arquivo de login existe. O código colado vai direto ao programa e não é gravado.
- **Só links do provedor** são oferecidos para abrir; qualquer outro na saída do programa é ignorado.
- **Agente que falta é instalado com o instalador oficial do provedor,** depois que a pessoa vê o comando e clica. Não precisa de Node nem de administrador. O app também procura o agente nas pastas desses instaladores, porque o do Claude Code no Windows não altera o `PATH`.
- **Desistir não deixa rastro:** a pasta criada para aquela tentativa é apagada se ninguém entrou. Uma pasta que já existia nunca é.

## Alternativas consideradas

- **Fazer o OAuth no app.** Exigiria se passar pelo cliente de cada provedor e guardar os tokens, o que eles não oferecem a terceiros e a ADR 0037 já recusou.
- **Levar o login de um computador a outro.** Copiar credencial é o que se quer evitar; autorizar de novo leva um minuto.

## Consequências

- Cada computador autoriza as suas contas.
- Se o texto do login do agente mudar, o link pode não aparecer na janela; o navegador continua sendo aberto por ele.
- O instalador é um script baixado do provedor na hora: confia-se nele como em quem faz o agente.
