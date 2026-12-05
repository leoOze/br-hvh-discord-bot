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

1. **Concluído no Discord:** painéis permanentes de 1v1, 2v2 e 5v5 publicados nos canais próprios. Cada painel mostra publicamente o total e os nomes de quem está buscando, com botões para entrar, sair e consultar **Minha busca**. A consulta e a confirmação de entrada são privadas e mostram o tempo decorrido; quando disponíveis, também incluem uma média recente de espera.
2. **Concluído no Worker:** fila persistente pela ordem de entrada, criação automática de partidas elegíveis e permissões dos canais configuradas para @everyone visualizar e ler o histórico sem enviar mensagens. Não é preciso executar `/lobby` para reabrir uma fila.
3. **Concluído no código:** ao formar a partida, separar o grupo seguinte. Em modos de equipe, votação de capitães, escolha dos times e veto; no 1v1, seguir ao veto. Voto no próprio nome é rejeitado e votos antigos em si mesmo não contam.
4. **Pendente:** testar cliques com membros comuns e concluir partidas reais nos três modos no CS2. A integração do site ainda não existe; ligar o site ao mesmo estado depois dessas validações. Ver a [especificação da fila](https://github.com/leoOze/br-hvh-site/blob/main/docs/PROXIMA-ENTREGA.md).

Em 5 de dezembro de 2026, o Worker de produção `premiere-discord-bot` foi publicado com a busca privada e os painéis. O endpoint temporário de configuração foi removido na publicação final. Testes locais cobrem a fila, prioridade e abertura da votação; eles não substituem a confirmação com contas reais nem uma partida completa no servidor CS2.

Quando mais de um modo estiver pronto, a prioridade entre modos segue a ordem em que chegou o último jogador necessário. Um jogador pode entrar em mais de uma fila, mas fica inelegível para outra escalação enquanto estiver em uma partida.

## Limites da publicação

Código público não significa serviço novo instalado. Nenhum deploy de produção nem alteração no servidor foi realizado para publicar estes repositórios. Não há banco de jogadores, ranking, IDs reais de canais, tokens, senhas ou jogo CS2 incluídos. Verificar README específico para o que já foi testado.

## Roadmap adicional

Cadastro de clãs e campeonatos entre clãs são uma fase futura solicitada. Regras de gestão de membros e competição ainda não definidas; não implementar no primeiro ciclo.

O usuário também pretende publicar minitutoriais no YouTube ensinando como jogar cada mapa. Vai estudar partidas de jogadores estrangeiros e produzir vídeos explicativos. Duração, ordem dos mapas e calendário ainda serão definidos; é conteúdo da comunidade, não uma função do bot.
