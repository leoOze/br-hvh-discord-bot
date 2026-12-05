# Estado e continuidade — 5 de dezembro de 2026

BR hvh é um projeto aberto de partidas competitivas com Discord, site e servidor CS2. O objetivo é permitir que outras comunidades configurem suas próprias instalações, sem reutilizar credenciais ou dados dos operadores originais.

## Decisões do produto

- Nome: BR hvh, com hvh em minúsculas.
- Interface inspirada na organização da Sofa League, com identidade própria brasileira: preto, verde predominante, pouco amarelo e imagens de Florianópolis ao pôr do sol.
- Foco inicial: 2v2 e 5v5. O bot atual também conserva 1v1 e 3v3.
- Site aberto para consulta; Discord como única autenticação prevista para participar.
- Contas Steam alternativas permitidas. O bot já possui vínculo múltiplo; limite futuro de até 30 e apresentação undercover ainda precisam ser fechados/implementados.
- Nova liga sem importar ranking ou histórico de jogadores. Não apagar banco de produção; criar implantação/temporada nova. Rating numérico inicial ainda pode ser ajustado; o código atual do bot usa base 1000.
- Site e Discord devem compartilhar a mesma autoridade de fila e resultado. A integração web ainda não existe.
- Um servidor CS2 atende uma partida por vez. Próxima fila pode reunir jogadores enquanto aguarda.
- Torneios brasileiros 2v2 entram depois do fluxo completo validado; não estão implementados.
- Hospedagem pretendida: frontend e backend na Cloudflare gratuita dentro das franquias, CS2 separado. Estimativa inicial de cerca de 20 usuários; orçamento máximo para o site de R$20/mês. Domínio próprio não incluído.

## Arquitetura

React apresenta as telas. Um Worker valida sessões e pedidos. O bot atual usa Durable Object SQLite como autoridade da fila. A ponte MatchZy consulta o backend, carrega a partida, sincroniza escalação e devolve resultado. A integração futura do site deve usar esse mesmo estado; nunca colocar token do bot, segredo da ponte ou senha administrativa no navegador.

## Próximos passos

1. Implementar primeiro no Discord os painéis permanentes de 1v1, 2v2 e 5v5. A fila por ordem de chegada cria a partida assim que houver jogadores elegíveis suficientes, sem exigir cargo Host ou /lobby. Preservar a prioridade de quem já espera e o vínculo SteamID64.
2. Organizar os canais dedicados à fila. Para @everyone, permitir visualização e leitura do histórico e negar envio de mensagens. Manter acesso aos botões e garantir que o bot consiga publicar e editar painéis. Validar permissões efetivas com um membro comum.
3. Ao formar a partida, separar imediatamente o grupo da fila seguinte. Em modos de equipe, iniciar a votação de capitães, depois a escolha dos times e o veto de mapas. No 1v1, cada jogador representa seu próprio lado e segue direto ao veto. Voto no próprio nome é rejeitado e votos antigos em si mesmo não contam.
4. Validar os três modos no Discord e no CS2 antes de retomar a integração do site. Ver a [especificação da fila](https://github.com/leoOze/br-hvh-site/blob/main/docs/PROXIMA-ENTREGA.md).

O código inclui a fila permanente, a rejeição de voto no próprio nome e a configuração de permissões pelo comando administrativo. Testes locais exercitam a rotação de quinze jogadores e a abertura da votação no 5v5. A ativação no Discord e a validação com o CS2 ainda estão pendentes.

Quando mais de um modo estiver pronto, a prioridade entre modos segue a ordem em que chegou o último jogador necessário. Um jogador pode entrar em mais de uma fila, mas fica inelegível para outra escalação enquanto estiver em uma partida.

## Limites da publicação

Código público não significa serviço novo instalado. Nenhum deploy de produção nem alteração no servidor foi realizado para publicar estes repositórios. Não há banco de jogadores, ranking, IDs reais de canais, tokens, senhas ou jogo CS2 incluídos. Verificar README específico para o que já foi testado.

## Roadmap adicional

Cadastro de clãs e campeonatos entre clãs são uma fase futura solicitada. Regras de gestão de membros e competição ainda não definidas; não implementar no primeiro ciclo.
