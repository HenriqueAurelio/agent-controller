# 0039 — As sessões no celular, servidas pelo próprio app

- **Status:** Aceita
- **Data:** 2027-01-01
- **Relacionada:** [ADR 0038](0038-sessoes-com-a-janela-fechada.md) (sessões com a janela fechada), [ADR 0033](0033-aviso-no-celular.md) (avisos no celular)

## Contexto

O pedido: longe do computador, ver as sessões, responder, continuar uma e criar outra. Quem responde a um agente manda ele rodar comandos; logo, **quem entra aqui controla o computador**. Não existe um nível de acesso menor a oferecer com honestidade, e o desenho parte daí.

## Decisão

- **O app serve uma página** ao navegador do celular. Não há servidor nosso, conta nem aplicativo para instalar.
- **Desligado por padrão.** Ligado, escuta em **um endereço só**, o da rede escolhida: Tailscale (recomendada, cifrada e de qualquer lugar), rede local, ou só este computador, para um túnel https da pessoa. Um endereço público nunca é oferecido, e não há opção de escutar em todos.
- **Cada celular é pareado** com um código mostrado no computador: 256 bits aleatórios, um uso, 5 minutos, anulado após 5 erros. O código vai depois do `#` do endereço, que não é enviado em pedido nenhum nem fica no histórico da página.
- **Depois disso vale um token por aparelho**, em cookie `HttpOnly` e `SameSite=Strict`. No disco fica só o hash. Cada aparelho pode ser desconectado, e perde na hora o que tinha aberto.
- **Nenhum outro site age pela pessoa:** pedido que muda algo exige JSON, um cabeçalho próprio e a mesma origem. A página tem CSP e não abre dentro de outra.
- **O que sai do computador é o necessário:** nomes, estado, conversa, diff e tela das sessões. A pasta e o e-mail das contas não vão.
- **Sessão nova só em pasta conhecida** (recente, favorita ou de uma sessão). As teclas do terminal são uma lista fixa.
- A conversa vem do arquivo que o agente grava, lendo só o fim dele; a aba Terminal mostra a tela como ela está, para o que a conversa não cobre.

## Alternativas consideradas

- **Um servidor intermediário nosso.** Funcionaria sem Tailscale, mas passaria código e conversas por terceiros, e seria um serviço a manter e a proteger.
- **Aplicativo nativo.** Duas lojas e dois códigos para as mesmas telas.
- **Responder pelos avisos do Telegram ou do ntfy.** Serve para "sim" e "não", não para ver o que mudou, e o conteúdo passaria por eles.

## Consequências

- Na rede local a conexão é HTTP, sem cifra: quem controla a rede pode ler e tomar o acesso. A tela diz isso e recomenda o Tailscale.
- Um celular perdido e desbloqueado dá acesso até ser desconectado no computador.
- Com o acesso ligado e o computador na tomada, o app pede ao sistema que não suspenda. Na bateria, não pede.
- `qrcode-generator` entra como dependência de desenvolvimento, embutida na interface (MIT, sem dependências).
