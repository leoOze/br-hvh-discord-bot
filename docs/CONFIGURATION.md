# Configuração da comunidade

Em `wrangler.toml`, use o nome do seu Worker. `CS2_ADDRESS` é IP:porta do jogo. `DISCORD_WL_ROLE_ID` é o cargo que libera administração ingame; WL não concede outras permissões Discord. Sem ID explícito, o código procura cargo chamado wl. A hierarquia Host é consultada no Discord.

Valores JSON abaixo são exemplos estruturais; substitua todos os identificadores:

```toml
HISTORY_CHANNELS = '{"2":"ID_HISTORICO_2V2","5":"ID_HISTORICO_5V5"}'
HOST_CHANNELS = '["ID_HOST_2V2","ID_HOST_5V5"]'
VOICE_ROOMS = '{"2":["ID_LOBBY_2V2","ID_TIME_A_2V2","ID_TIME_B_2V2"],"5":["ID_LOBBY_5V5","ID_TIME_A_5V5","ID_TIME_B_5V5"]}'
```

HOST_CHANNELS começa vazio: limpeza automática desabilitada até configurar os canais. Listar um canal habilita a exclusão das mensagens conforme a lógica do bot. Faça isso somente em canais dedicados à fila.

VOICE_ROOMS usa [lobby, time A, time B] por quantidade de jogadores de cada equipe. Quem estiver na sala lobby pode ser movido quando a partida for liberada. HISTORY_CHANNELS recebe os resumos.

MAP_POOL opcional é um array JSON de 2 a 25 mapas distintos. Os padrões por modo estão no início de worker.js; use somente mapas instalados e compatíveis com o modo. Cadastre seus próprios SteamIDs pelo Discord. Não edite dados pessoais diretamente no código.

Segredos: DISCORD_TOKEN, DISCORD_PUBLIC_KEY, DISCORD_GUILD_ID, MATCH_BRIDGE_TOKEN e CS2_PASSWORD. Arquivo .dev.vars.example é somente modelo; valores reais ficam em .dev.vars local ignorado ou nos secrets do Wrangler. DISCORD_APP_ID é necessário ao registro de comandos.
