# [BR hvh] Discord Bot — 2v2 e 5v5

Bot de partidas competitivas em Cloudflare Workers, com Durable Object SQLite. Código derivado da instalação existente, preparado para cada comunidade configurar seus próprios canais e servidor. Inclui modos 1v1, 2v2, 3v3 e 5v5; foco do novo site em 2v2/5v5.

## Funcionalidades presentes

- Cadastro e múltiplos SteamIDs por usuário Discord; cadastro delegado, consulta e unlink.
- Cargo Host ou superior para abrir lobby; voto em capitães, escolha de times e veto com prazos.
- Duas partidas na sequência: uma atual e outra esperando, com jogadores da atual podendo entrar na próxima.
- Início 4v4 quando o lobby 5v5 tem oito inscritos; remoção de fila, substituição e troca de equipe com permissão.
- Salas de voz por equipe, histórico por modo, rating e confirmação do resultado pelo MatchZy.
- Cargo WL temporário sincroniza permissões no jogo; retirar o cargo revoga o acesso.
- Limpeza de canais configurados pode apagar mensagens de todos os participantes, preservando os cards de partidas ativas.

## Requisitos e instalação

Node.js atual, npm, conta Cloudflare e aplicativo Discord próprio. Instale o aplicativo no servidor Discord com `bot` e `applications.commands`. Configure permissões para ver canais, enviar mensagens/embeds, mover membros e, se habilitar limpeza, gerenciar mensagens. O cargo do bot precisa estar acima dos cargos que deve movimentar.

```sh
npx wrangler login
npx wrangler secret put DISCORD_TOKEN
npx wrangler secret put DISCORD_PUBLIC_KEY
npx wrangler secret put DISCORD_GUILD_ID
npx wrangler secret put MATCH_BRIDGE_TOKEN
npx wrangler secret put CS2_PASSWORD
npx wrangler deploy
```

Configure no Discord Developer Portal o endpoint `https://SEU_WORKER.workers.dev/interactions`. Gere um segredo aleatório de no mínimo 32 caracteres para MATCH_BRIDGE_TOKEN; use o mesmo no arquivo privado do MatchZy. Nunca publique esse segredo.

Edite `wrangler.toml` com seu CS2_ADDRESS e canais. Veja [configuração](docs/CONFIGURATION.md). As variáveis do aplicativo e de registro devem ser suas, não da instalação original.

Para registrar comandos, defina DISCORD_TOKEN, DISCORD_APP_ID e DISCORD_GUILD_ID no ambiente do terminal e rode:

```sh
node register.mjs
```

Pode passar nomes para registrar somente comandos específicos. O comando altera o aplicativo Discord indicado pelas variáveis. Não rode sobre um aplicativo de produção sem conferir os valores.

## Testes

```sh
node worker.test.mjs
```

Testes locais usam IDs sintéticos e chamadas Discord simuladas. Cobrem fluxo manual e por prazo, assinatura das interações, voz, WL, substituição, movimentação, cadastro múltiplo, duas filas e resultados. Não substituem teste no Discord/CS2 real.

## Painéis permanentes

Após publicar o Worker, registre `painel-fila` com `node register.mjs painel-fila`. Um administrador roda `/painel-fila` no canal de texto dedicado a cada modo. O comando mantém as demais permissões de @everyone e configura visualização, histórico e bloqueio de envio. O bot precisa conseguir gerenciar as permissões do canal e publicar mensagens após a mudança. Verifique também as permissões adicionais de cargos e do próprio bot.

Os jogadores usam **Entrar na fila**, **Sair da fila** e **Minha busca**. O painel lista publicamente os nomes de quem está buscando e atualiza o total e a lista ao entrar ou sair. A interação também responde em privado. **Minha busca** mostra o tempo decorrido e, quando já houver amostras, a média recente. A ordem persiste. A partida recebe seu próprio card de votação e veto. O painel permanece disponível durante o jogo. Rodar o comando novamente no mesmo canal substitui os botões antigos sem perder a fila.

## Ranking novo

Uma implantação nova tem estado vazio. O código inicia rating em 1000 quando necessário; não importa jogadores nem classificações antigas. Não remova um Durable Object existente para iniciar a nova liga: use Worker/namespace novo.

## O que falta

Login e API do site ainda não implementados. Sistema de torneios ainda é planejamento. A versão Python anterior não faz parte desta distribuição para evitar confusão com o Worker ativo.

Leia [estado e próximos passos](docs/STATUS.md) e [protocolo da ponte](docs/BRIDGE.md).

## Projetos relacionados

- [Bot do Discord](https://github.com/leoOze/br-hvh-discord-bot)
- [Site React](https://github.com/leoOze/br-hvh-site)
- [Servidor CS2](https://github.com/leoOze/br-hvh-cs2-server)
