# 0040 — Pedidos por voz com o ditado que o sistema já tem

- **Status:** Aceita
- **Data:** 2027-01-01
- **Relacionada:** [ADR 0036](0036-orquestrador-nao-ide.md), [ADR 0039](0039-sessoes-no-celular.md)

## Contexto

O pedido: falar com os agentes em vez de digitar. Transformar fala em texto e entender o pedido são dois problemas; o primeiro já está resolvido no sistema de cada pessoa.

## Decisão

- **A fala vira texto fora do app.** No Windows, o app abre o ditado do próprio sistema (`Windows+H`) sobre o campo. No celular, o botão de falar usa o reconhecimento do navegador, que só existe em página segura (https); sem ele, vale o microfone do teclado.
- **O texto vira um pedido no app**, com regras simples e nos três idiomas: mandar para uma sessão, abrir, permitir, negar, criar uma sessão. O que não é um comando é texto para a sessão aberta.
- **Nada do que foi ouvido é feito sem aparecer antes.** A pessoa vê "Enviar a Loja: …" e confirma. Vale em dobro para permitir um comando.
- O atalho (`Ctrl+Shift+L`) pode funcionar com o app atrás de outras janelas; isso vem desligado.

## Alternativas consideradas

- **Reconhecimento embutido (Whisper local).** Funcionaria sem rede e em qualquer sistema, mas traz um modelo de centenas de MB e um executável por plataforma, contra a ideia de um app leve. Dá para acrescentar depois, sem mudar o resto.
- **Serviço de transcrição pago.** Mais uma chave e mais um lugar para onde a voz vai.
- **Um modelo para interpretar o pedido.** Lento e caro para cinco comandos.

## Consequências

- O áudio é tratado por quem faz o ditado (Microsoft, Google ou Apple), conforme a configuração de cada um. O app não grava nem recebe áudio.
- No Linux não há ditado do sistema para abrir: usa-se o que a pessoa tiver instalado, ou o celular.
