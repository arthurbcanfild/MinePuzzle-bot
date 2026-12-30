# MinePuzzle bot

Bots para dois jogos do MinePuzzle. Cada um é um arquivo separado:

- `colmeia-bot.user.js`, para a [Colmeia de Crafting](https://minepuzzle.net/pt/colmeia-de-crafting/): lê os 7 itens da
  colmeia, descobre todas as receitas possíveis e monta cada uma na mesa, clicando como um jogador.
- `cave-fundo-bot.user.js`, para o [Cave Fundo](https://minepuzzle.net/pt/cave-fundo/): responde cada pergunta com a
  resposta válida que menos gente deu, que é a que cava mais fundo.

## Instalar

1. Instale a extensão [Tampermonkey](https://www.tampermonkey.net/) no navegador.
2. No painel do Tampermonkey, crie um script novo, apague o conteúdo e cole o arquivo do bot inteiro. Salve.
   Para usar os dois, crie um script para cada.
3. Abra o jogo. O painel do bot aparece no canto inferior direito.

Sem extensão: abra o jogo, aperte F12, cole o arquivo no Console e dê Enter (vale até recarregar a página).

## Colmeia de Crafting

- **Resolver**: monta e confirma todas as receitas que faltam.
- **Dica**: monta uma receita que falta, sem confirmar.
- **Parar**: interrompe. "Resolver" continua de onde parou.
- **Velocidade**: Devagar, Normal ou Turbo.
- **Data + Abrir**: abre a colmeia de qualquer dia.

O site só deixa jogar a colmeia do dia uma vez. As outras datas abrem pelo recurso "Desafiar um amigo" do jogo: são
partidas avulsas, que não mudam o resultado de hoje nem a sequência de dias. O aviso de desafio que aparece
("Dia 31/12") é só o nome que o bot dá ao link. Se você usa o Console, cole o bot de novo depois de abrir outra data.

O bot não calcula a resposta pela semente do dia (a data só serve pra abrir a colmeia). Ele usa os itens que estão na tela e a lista de receitas que o
próprio jogo carrega, e testa quais receitas dá pra fazer só com esses itens.

## Cave Fundo

- **Resolver**: joga até o fim. Pode ser ligado antes de clicar em Começar.
- **Dica**: mostra as três melhores respostas da pergunta, sem responder.
- **Parar**: interrompe. O relógio de 15 segundos continua correndo.
- **Data + Abrir**: abre a partida de qualquer dia, do mesmo jeito que na Colmeia.

O bot usa as regras e a contagem de respostas do dia que o jogo já entrega ao navegador, então sabe quantos blocos cada
resposta vale. As respostas de quem joga definem a raridade para todo mundo; por isso, no dia em que você usa o bot (até
a Dica), as suas não entram nessa conta.

No **multijogador**, clique em Resolver já na tela de espera da sala. Em sala privada funciona com qualquer nick: avise os
amigos. Em sala pública, só com um nick que tenha "bot" (ex.: `Steve_bot`), para os outros saberem. "Trapaça" é um
dos motivos de denúncia do jogo, e o site pode suspender quem for denunciado. Lá quem dá os
pontos é o servidor, e o bot prevê com a contagem do último dia em que cada pergunta caiu no desafio do dia (nas
partidas de teste, errou por no máximo 2 pontos). Na primeira vez ele baixa cerca de um mês dessas contagens e guarda no
navegador; depois, só os dias novos.

## Testes

```
npm test                 # regras dos dois bots, sem internet
npm run test:site        # Colmeia no site de verdade (precisa do Playwright)
npm run test:site:cave   # Cave Fundo no site de verdade; o multijogador usa um servidor simulado
```
