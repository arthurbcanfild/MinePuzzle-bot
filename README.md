# projeto-mine

Bot para a [Colmeia de Crafting](https://minepuzzle.net/pt/colmeia-de-crafting/) do MinePuzzle. Ele lê os 7 itens
da colmeia, descobre todas as receitas possíveis e monta cada uma na mesa, clicando como um jogador.

## Instalar

1. Instale a extensão [Tampermonkey](https://www.tampermonkey.net/) no navegador.
2. No painel do Tampermonkey, crie um script novo, apague o conteúdo e cole o `colmeia-bot.user.js` inteiro. Salve.
3. Abra o jogo. O painel do bot aparece no canto inferior direito.

Sem extensão: abra o jogo, aperte F12, cole o arquivo no Console e dê Enter (vale até recarregar a página).

## Usar

- **Resolver**: monta e confirma todas as receitas que faltam.
- **Dica**: monta uma receita que falta, sem confirmar.
- **Parar**: interrompe. "Resolver" continua de onde parou.
- **Velocidade**: Devagar, Normal ou Turbo.

O jogo só deixa jogar a colmeia do dia uma vez: depois que o bot completa, a próxima é só amanhã.

## Como funciona

O bot não calcula a resposta pela semente do dia. Ele usa os itens que estão na tela e a lista de receitas que o
próprio jogo carrega, e testa quais receitas dá pra fazer só com esses itens.

## Testes

```
npm test                 # solver, sem internet
npm run test:site        # joga 8 dias no site de verdade (precisa do Playwright)
```
