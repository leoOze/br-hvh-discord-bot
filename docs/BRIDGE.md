# Ponte de partidas

Endpoint do Worker: POST /match-bridge. Autenticação: cabeçalho Authorization com Bearer e MATCH_BRIDGE_TOKEN. O segredo deve coincidir com o arquivo privado premiere-bridge.token do plugin MatchZy.

O MatchZy consulta a ponte a cada três segundos com jogadores conectados, recebe a partida atual, permissões temporárias WL e comandos de equipe. As revisões de escalação recebem confirmação após aplicação. O mapa carregado também é confirmado antes da liberação. O resultado final retorna ao Worker e é aplicado com proteção contra duplicação.

Configure BR_HVH_BRIDGE_URL no ambiente do servidor com a URL completa https://SEU_WORKER.workers.dev/match-bridge. Não coloque o endereço de outra comunidade.

O Worker publica só a primeira partida elegível; a próxima espera. Atualizar o código no GitHub não modifica o servidor. Instalação precisa de validação própria e janela de manutenção.

Uma instalação sem token de ponte deixa a integração desativada. Um token sem URL configurada produzirá erro de configuração; não é um modo de teste conectado.
